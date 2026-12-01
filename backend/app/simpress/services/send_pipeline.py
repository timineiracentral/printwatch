"""Orquestração batch Zap: claims-on-success, pacing, audit (CAD-02/03/04, OPS-02).

Pacing D-07/D-08 é obrigatório (sem flag de desligamento nesta fase).
"""
from __future__ import annotations

import asyncio
import logging
import random
import re
from dataclasses import dataclass, field
from datetime import date, datetime, timezone
from typing import Any, Awaitable, Callable
from zoneinfo import ZoneInfo

from sqlalchemy.orm import Session

from app.simpress import phone
from app.simpress.config import simpress_settings
from app.simpress.services import (
    audit_service,
    cadence_service,
    document_store,
    invoices_service,
    links_service,
    paid_service,
    send_claims,
    variants,
)

try:
    from app.simpress.clients.zapresponder import ZapResponderClient
except ImportError:
    ZapResponderClient = None  # type: ignore[misc, assignment]

logger = logging.getLogger(__name__)

_SP = ZoneInfo("America/Sao_Paulo")

# ponytail: asyncio.Lock global — seguro com uvicorn single-worker; upgrade para file lock se multi-worker
_SEND_LOCK = asyncio.Lock()
_send_active = False

_SECRET_PATTERNS = (
    re.compile(r"(?i)password\s*="),
    re.compile(r"(?i)email\s*="),
    re.compile(r"(?i)pass\s*="),
    re.compile(r"(?i)api_key"),
)

_STAGE_ADVANCE = {
    "reminded_5d": "reminded_5d",
    "reminded_10d": "reminded_10d",
    "overdue_urgent": "overdue_urgent",
}

# Estágios do botão "Pago" (D-10/D-11, D-13). O recheck +7d reusa o mesmo envio
# com outro estágio — ver services/button_reconfirm.py.
PAGO_STAGE = "pago_buttons"
RECONFIRM_STAGE = "pago_reconfirm"


class Pacer:
    """D-07/D-08: 20–60s entre POSTs e 60–300s a cada 30 POSTs."""

    def __init__(self, sleep: Callable[[float], Awaitable[None]]) -> None:
        self._sleep = sleep
        self.post_count = 0

    async def before_post(self) -> None:
        if self.post_count > 0:
            await self._sleep(random.uniform(20, 60))

    async def after_post(self) -> None:
        self.post_count += 1
        if self.post_count % 30 == 0:
            await self._sleep(random.uniform(60, 300))


def pago_claim_part(confirm_cycle: int | None) -> str:
    """Parte do claim por ciclo — `SendClaim.part` tem 16 chars."""
    return f"c{int(confirm_cycle or 0)}"


class RemindInProgress(Exception):
    """Batch remind já em execução."""


@dataclass
class RemindBatchSummary:
    aborted: bool = False
    sent_count: int = 0
    errors: list[str] = field(default_factory=list)


def _utc_now() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)


def _sp_today() -> date:
    return datetime.now(timezone.utc).astimezone(_SP).date()


def _sanitize_error(msg: str) -> str:
    text = str(msg)[:500]
    for pat in _SECRET_PATTERNS:
        text = pat.sub("[redacted]", text)
    import os

    for env_key in ("SIMPRESS_EMAIL", "SIMPRESS_PASSWORD", "ZAP_API_KEY"):
        val = os.environ.get(env_key, "")
        if val and val in text:
            text = text.replace(val, "[redacted]")
    return text


def _default_zap_factory() -> Any:
    if ZapResponderClient is None:
        raise RuntimeError("ZapResponderClient indisponível")
    return ZapResponderClient()


def _stage_complete_for_invoice(
    db: Session, invoice: Any, stage: str
) -> bool:
    contacts = links_service.contacts_for_cnpj(
        db, invoice.cnpj_id, include_inactive=False
    )
    if not contacts:
        return False
    for contact in contacts:
        if not send_claims.has_claim(
            db,
            invoice_id=invoice.id,
            stage=stage,
            contact_id=contact.id,
            part="text",
        ):
            return False
        if not send_claims.has_claim(
            db,
            invoice_id=invoice.id,
            stage=stage,
            contact_id=contact.id,
            part="document",
        ):
            return False
    return True


def _build_stage_complete_map(db: Session, invoice: Any) -> dict[str, bool]:
    complete: dict[str, bool] = {}
    for stage in ("new", "reminded_5d", "reminded_10d", "overdue_urgent"):
        if _stage_complete_for_invoice(db, invoice, stage):
            complete[stage] = True
    return complete


def _due_date_str(invoice: Any) -> str:
    due_at = getattr(invoice, "due_at", None)
    if due_at is None:
        return ""
    if isinstance(due_at, datetime):
        if due_at.tzinfo is not None:
            return due_at.astimezone(_SP).date().isoformat()
        return due_at.date().isoformat()
    if isinstance(due_at, date):
        return due_at.isoformat()
    return ""


def _variant_fields(invoice: Any, cnpj_name: str) -> dict[str, str]:
    amount = getattr(invoice, "amount", None)
    return {
        "invoice_number": str(invoice.invoice_number),
        "amount": f"{amount:.2f}" if amount is not None else "",
        "due_date": _due_date_str(invoice),
        "cnpj_name": cnpj_name,
        "reference": str(invoice.reference or ""),
    }


async def _try_send_text(
    client: Any, *, number: str, message: str
) -> tuple[bool, int | None, str | None]:
    try:
        result = await client.send_text(number=number, message=message)
    except Exception as exc:
        return False, None, _sanitize_error(str(exc))
    if isinstance(result, dict):
        if result.get("error") is True or (result.get("status") or 0) >= 400:
            return False, result.get("status"), None
        provider_id = result.get("id")
        return True, result.get("status"), str(provider_id) if provider_id else None
    return True, 200, None


async def _try_send_document(
    client: Any, *, number: str, url: str, file_name: str
) -> tuple[bool, int | None, str | None]:
    try:
        result = await client.send_document(
            number=number, url=url, file_name=file_name
        )
    except Exception as exc:
        return False, None, _sanitize_error(str(exc))
    if isinstance(result, dict):
        if result.get("error") is True or (result.get("status") or 0) >= 400:
            return False, result.get("status"), None
        provider_id = result.get("id")
        return True, result.get("status"), str(provider_id) if provider_id else None
    return True, 200, None


async def _try_send_template(
    client: Any,
    *,
    number: str,
    template_name: str,
    language: str,
    variables: dict[str, Any],
) -> tuple[bool, int | None, str | None]:
    try:
        result = await client.send_template(
            number=number,
            template_name=template_name,
            language=language,
            variables=variables,
        )
    except Exception as exc:
        return False, None, _sanitize_error(str(exc))
    if isinstance(result, dict):
        if result.get("error") is True or (result.get("status") or 0) >= 400:
            return False, result.get("status"), None
        provider_id = result.get("id")
        return True, result.get("status"), str(provider_id) if provider_id else None
    return True, 200, None


async def _try_send_buttons(
    client: Any,
    *,
    number: str,
    template_name: str,
    language: str,
    variables: dict[str, Any],
) -> tuple[bool, int | None, str | None]:
    try:
        result = await client.send_buttons(
            number=number,
            template_name=template_name,
            language=language,
            variables=variables,
        )
    except Exception as exc:
        return False, None, _sanitize_error(str(exc))
    if isinstance(result, dict):
        if result.get("error") is True or (result.get("status") or 0) >= 400:
            return False, result.get("status"), None
        provider_id = result.get("id")
        return True, result.get("status"), str(provider_id) if provider_id else None
    return True, 200, None


_POSITIONAL_PLACEHOLDER = re.compile(r"\{\{\s*(\d+)\s*\}\}")
_NAMED_PLACEHOLDER = re.compile(r"\{\{\s*([A-Za-z_][A-Za-z0-9_]*)\s*\}\}")


@dataclass(frozen=True)
class TemplateBody:
    """Variáveis que o BODY de um template Meta pede."""

    slots: int = 0
    named: tuple[str, ...] = ()


def body_placeholders(template: dict[str, Any]) -> TemplateBody:
    """Conta `{{1}}…{{n}}` (ou coleta `{{nome}}`) no BODY do template."""
    text = ""
    for component in template.get("components") or []:
        if isinstance(component, dict) and component.get("type") == "BODY":
            text = component.get("text") or ""
            break
    numbers = {int(n) for n in _POSITIONAL_PLACEHOLDER.findall(text)}
    named = tuple(dict.fromkeys(_NAMED_PLACEHOLDER.findall(text)))
    return TemplateBody(slots=max(numbers) if numbers else 0, named=named)


def find_template(
    templates: list[dict[str, Any]], name: str
) -> dict[str, Any] | None:
    for template in templates:
        if (template.get("name") or "") == name:
            return template
    return None


def pago_template_variables(
    *, contact_name: str, invoice: Any, slots: int
) -> dict[str, Any]:
    """Body do template de confirmação, cortado/completado para `slots`.

    A Meta recusa o envio (#100) quando a contagem não bate com o template, por
    isso quem manda é o template, não esta lista. Sobrando posição, vai string
    vazia — melhor um campo em branco do que o envio inteiro recusado.
    """
    if slots <= 0:
        return {}
    amount = getattr(invoice, "amount", None)
    values = [
        contact_name or "cliente",
        str(invoice.invoice_number),
        f"{amount:.2f}" if amount is not None else "",
        _due_date_str(invoice),
        str(getattr(invoice, "reference", "") or ""),
    ]
    values.extend([""] * max(0, slots - len(values)))
    return {"body_text": values[:slots]}


class PagoTemplate:
    """Resolve uma vez por batch quantas variáveis o template de Pago pede.

    `slots()` devolve None quando não dá para enviar com segurança: template
    ausente do catálogo, ou com variáveis nomeadas — o wrapper Zap só aceita
    `body_text` posicional, então `{{nome}}` não teria como ser preenchido.
    """

    def __init__(self, db: Session, client: Any) -> None:
        self._db = db
        self._client = client
        self._resolved = False
        self._slots: int | None = None

    def _refuse(self, reason: str) -> None:
        audit_service.append_audit(
            self._db,
            channel="whatsapp",
            part="batch",
            stage=PAGO_STAGE,
            outcome="fail",
            contact_name=reason,
        )

    async def slots(self) -> int | None:
        if self._resolved:
            return self._slots
        self._resolved = True

        name = simpress_settings.zap_template_pago
        if not name:
            return None

        lister = getattr(self._client, "list_templates", None)
        if not callable(lister):
            self._refuse("zap_pago_catalog_unavailable")
            return None
        try:
            templates = await lister()
        except Exception:
            self._refuse("zap_pago_catalog_unavailable")
            return None

        template = find_template(templates, name)
        if template is None:
            self._refuse("zap_pago_template_missing")
            return None

        body = body_placeholders(template)
        if body.named:
            self._refuse("zap_pago_template_named_params")
            return None

        self._slots = body.slots
        return self._slots


async def send_pago_buttons(
    db: Session,
    client: Any,
    invoice: Any,
    *,
    stage: str,
    pacer: Pacer,
    wa_mode: str,
    pago: PagoTemplate,
) -> int:
    """Envia o botão "Pago" a cada contato ativo, buttons-only (D-10/D-11).

    Claim por `confirm_cycle × contato` registrado só no sucesso; nunca mexe em
    `confirm_cycle` (dono único = `paid_service.apply_user_pago`, D-15).
    Sem `ZAP_TEMPLATE_PAGO` a função é no-op — confirmação desligada.
    """
    template_name = simpress_settings.zap_template_pago
    if not template_name or wa_mode != "oficial":
        return 0
    if paid_service.is_hard_stop(paid_service.signals_for(invoice)):
        return 0

    slots = await pago.slots()
    if slots is None:
        return 0

    contacts = links_service.contacts_for_cnpj(
        db, invoice.cnpj_id, include_inactive=False
    )
    if not contacts:
        return 0

    part = pago_claim_part(getattr(invoice, "confirm_cycle", 0))
    sent = 0
    for contact in contacts:
        if send_claims.has_claim(
            db,
            invoice_id=invoice.id,
            stage=stage,
            contact_id=contact.id,
            part=part,
        ):
            continue

        digits = phone.normalize_phone(contact.phone)
        try:
            phone.validate_phone(digits)
        except ValueError:
            continue

        await pacer.before_post()
        ok, http_status, provider_id = await _try_send_buttons(
            client,
            number=digits,
            template_name=template_name,
            language=simpress_settings.zap_template_lang,
            variables=pago_template_variables(
                contact_name=contact.name or "", invoice=invoice, slots=slots
            ),
        )
        audit_service.append_audit(
            db,
            channel="whatsapp",
            part="buttons",
            stage=stage,
            outcome="ok" if ok else "fail",
            contact_id=contact.id,
            contact_name=contact.name,
            contact_phone=digits,
            invoice_id=invoice.id,
            http_status=http_status,
            provider_message_id=provider_id,
            variant_id=template_name if ok else None,
        )
        await pacer.after_post()
        if ok:
            send_claims.record_success(
                db,
                invoice_id=invoice.id,
                stage=stage,
                contact_id=contact.id,
                part=part,
                provider_message_id=provider_id,
            )
            sent += 1
    return sent


async def _send_pago_after_launch(
    db: Session,
    client: Any,
    invoice: Any,
    *,
    pacer: Pacer,
    wa_mode: str,
    pago: PagoTemplate,
) -> int:
    """D-10: só depois que o lançamento fechou para todos os contatos."""
    if paid_service.blocks_cadence_drip(paid_service.signals_for(invoice)):
        return 0
    if not _stage_complete_for_invoice(db, invoice, "new"):
        return 0
    return await send_pago_buttons(
        db,
        client,
        invoice,
        stage=PAGO_STAGE,
        pacer=pacer,
        wa_mode=wa_mode,
        pago=pago,
    )


async def _resolve_whatsapp_mode(client: Any) -> str:
    forced = (simpress_settings.zap_whatsapp_mode or "auto").strip().lower()
    if forced in ("oficial", "qr"):
        return forced
    detect = getattr(client, "detect_channel", None)
    if callable(detect):
        mode = await detect()
        if mode in ("oficial", "qr"):
            return mode
    return "qr"


def _oficial_template_variables(
    *,
    contact_name: str,
    fields: dict[str, str],
    doc_url: str | None,
    file_name: str,
) -> dict[str, Any]:
    """Variáveis Zap/Meta para ``printwatch_fatura_lembrete_v2``.

    body_text: nome, nota, referencia, valor, vencimento, link.

    ponytail: não envia ``header_document``. Live 2026-12-01: ZIP/PDF no header
    devolve wamid mas frequentemente não chega no handset; SEMHDR (só body+CTA)
    entregou e o download funcionou. Teto: anexo no bubble. Upgrade: hospedar PDF
    que a Meta aceite de forma confiável, ou media id upload via Zap.
    ``file_name`` mantido na assinatura p/ callers; unused enquanto sem header.
    """
    _ = file_name
    variables: dict[str, Any] = {
        "body_text": [
            contact_name or "cliente",
            fields.get("invoice_number") or "",
            fields.get("reference") or "",
            fields.get("amount") or "",
            fields.get("due_date") or "",
            doc_url or "",
        ]
    }
    if doc_url and simpress_settings.zap_template_button_dynamic:
        token = doc_url.rstrip("/").rsplit("/", 1)[-1]
        variables["buttons"] = [
            {"type": "URL", "content": [{"type": "text", "value": token}]}
        ]
    return variables


async def run_remind_batch(
    db: Session,
    *,
    zap_factory: Callable[[], Any] | None = None,
    sleep: Callable[[float], Awaitable[None]] | None = None,
    min_posts_for_test: int | None = None,
) -> RemindBatchSummary:
    global _send_active
    summary = RemindBatchSummary()
    _sleep = sleep or asyncio.sleep

    if _send_active and _SEND_LOCK.locked():
        raise RemindInProgress()
    _send_active = True

    pacer = Pacer(_sleep)

    # D-07/D-08: pauses obrigatórias — 20–60s entre POSTs; 60–300s a cada 30 POSTs
    async def _pace_before_post() -> None:
        await pacer.before_post()

    async def _pace_after_post() -> None:
        await pacer.after_post()

    try:
        async with _SEND_LOCK:
            factory = zap_factory or _default_zap_factory
            client = factory()

            connected = await client.is_connected()
            if not connected:
                audit_service.append_audit(
                    db,
                    channel="whatsapp",
                    part="batch",
                    stage="",
                    outcome="fail",
                    contact_name="zap_offline",
                )
                summary.aborted = True
                return summary

            wa_mode = await _resolve_whatsapp_mode(client)
            pago = PagoTemplate(db, client)
            if wa_mode == "oficial" and not simpress_settings.zap_template_remind:
                audit_service.append_audit(
                    db,
                    channel="whatsapp",
                    part="batch",
                    stage="",
                    outcome="fail",
                    contact_name="zap_template_missing",
                )
                summary.aborted = True
                summary.errors.append("ZAP_TEMPLATE_REMIND required for oficial mode")
                return summary

            today = _sp_today()

            for invoice in invoices_service.list_open_invoices(db):
                try:
                    stage_complete = _build_stage_complete_map(db, invoice)
                    due_stage = cadence_service.next_due_stage(
                        invoice, today, stage_complete
                    )
                    if due_stage is None:
                        # Retry do botão Pago nos dias em que o drip não tem nada a
                        # fazer — sem isso um envio que falhou no lançamento nunca
                        # voltaria, porque o gate de cadência já disse None.
                        summary.sent_count += await _send_pago_after_launch(
                            db,
                            client,
                            invoice,
                            pacer=pacer,
                            wa_mode=wa_mode,
                            pago=pago,
                        )
                        continue

                    contacts = links_service.contacts_for_cnpj(
                        db, invoice.cnpj_id, include_inactive=False
                    )
                    if not contacts:
                        continue

                    from app.simpress.db.models import Cnpj

                    cnpj_row = db.get(Cnpj, invoice.cnpj_id)
                    cnpj_name = cnpj_row.name if cnpj_row else ""

                    fields = _variant_fields(invoice, cnpj_name)

                    for contact in contacts:
                        digits = phone.normalize_phone(contact.phone)
                        try:
                            phone.validate_phone(digits)
                        except ValueError:
                            audit_service.append_audit(
                                db,
                                channel="whatsapp",
                                part="text",
                                stage=due_stage,
                                outcome="fail",
                                contact_id=contact.id,
                                contact_name=contact.name,
                                contact_phone=digits,
                                invoice_id=invoice.id,
                            )
                            continue

                        if wa_mode == "oficial":
                            # Um POST template cobre texto+doc (D-15 adaptado ao Oficial).
                            already_text = send_claims.has_claim(
                                db,
                                invoice_id=invoice.id,
                                stage=due_stage,
                                contact_id=contact.id,
                                part="text",
                            )
                            already_doc = send_claims.has_claim(
                                db,
                                invoice_id=invoice.id,
                                stage=due_stage,
                                contact_id=contact.id,
                                part="document",
                            )
                            if already_text and already_doc:
                                continue

                            doc_url: str | None = None
                            try:
                                doc_url = document_store.public_url(invoice)
                            except ValueError:
                                doc_url = None
                            file_name = f"boleto-{invoice.invoice_number}.zip"
                            variables = _oficial_template_variables(
                                contact_name=contact.name or "",
                                fields=fields,
                                doc_url=doc_url,
                                file_name=file_name,
                            )

                            await _pace_before_post()
                            ok, http_status, provider_id = await _try_send_template(
                                client,
                                number=digits,
                                template_name=simpress_settings.zap_template_remind,
                                language=simpress_settings.zap_template_lang,
                                variables=variables,
                            )

                            audit_service.append_audit(
                                db,
                                channel="whatsapp",
                                part="template",
                                stage=due_stage,
                                outcome="ok" if ok else "fail",
                                contact_id=contact.id,
                                contact_name=contact.name,
                                contact_phone=digits,
                                invoice_id=invoice.id,
                                http_status=http_status,
                                provider_message_id=provider_id,
                                variant_id=simpress_settings.zap_template_remind
                                if ok
                                else None,
                            )
                            await _pace_after_post()
                            if ok:
                                for part in ("text", "document"):
                                    if not send_claims.has_claim(
                                        db,
                                        invoice_id=invoice.id,
                                        stage=due_stage,
                                        contact_id=contact.id,
                                        part=part,
                                    ):
                                        send_claims.record_success(
                                            db,
                                            invoice_id=invoice.id,
                                            stage=due_stage,
                                            contact_id=contact.id,
                                            part=part,
                                            provider_message_id=provider_id,
                                        )
                                summary.sent_count += 1
                            continue

                        for part in ("text", "document"):
                            if send_claims.has_claim(
                                db,
                                invoice_id=invoice.id,
                                stage=due_stage,
                                contact_id=contact.id,
                                part=part,
                            ):
                                continue

                            await _pace_before_post()

                            if part == "text":
                                variant_id, body = variants.pick_variant(
                                    due_stage, fields
                                )
                                ok, http_status, provider_id = await _try_send_text(
                                    client, number=digits, message=body
                                )
                                audit_service.append_audit(
                                    db,
                                    channel="whatsapp",
                                    part="text",
                                    stage=due_stage,
                                    outcome="ok" if ok else "fail",
                                    contact_id=contact.id,
                                    contact_name=contact.name,
                                    contact_phone=digits,
                                    invoice_id=invoice.id,
                                    http_status=http_status,
                                    provider_message_id=provider_id,
                                    variant_id=variant_id if ok else None,
                                )
                                await _pace_after_post()
                                if ok:
                                    send_claims.record_success(
                                        db,
                                        invoice_id=invoice.id,
                                        stage=due_stage,
                                        contact_id=contact.id,
                                        part="text",
                                        provider_message_id=provider_id,
                                    )
                                    summary.sent_count += 1
                                continue

                            # document part
                            doc_url = None
                            try:
                                doc_url = document_store.public_url(invoice)
                            except ValueError:
                                doc_url = None

                            if doc_url is None:
                                audit_service.append_audit(
                                    db,
                                    channel="whatsapp",
                                    part="document",
                                    stage=due_stage,
                                    outcome="fail",
                                    contact_id=contact.id,
                                    contact_name=contact.name,
                                    contact_phone=digits,
                                    invoice_id=invoice.id,
                                )
                                await _pace_after_post()
                                continue

                            file_name = f"boleto-{invoice.invoice_number}.zip"
                            ok, http_status, provider_id = await _try_send_document(
                                client,
                                number=digits,
                                url=doc_url,
                                file_name=file_name,
                            )
                            audit_service.append_audit(
                                db,
                                channel="whatsapp",
                                part="document",
                                stage=due_stage,
                                outcome="ok" if ok else "fail",
                                contact_id=contact.id,
                                contact_name=contact.name,
                                contact_phone=digits,
                                invoice_id=invoice.id,
                                http_status=http_status,
                                provider_message_id=provider_id,
                            )
                            await _pace_after_post()
                            if ok:
                                send_claims.record_success(
                                    db,
                                    invoice_id=invoice.id,
                                    stage=due_stage,
                                    contact_id=contact.id,
                                    part="document",
                                    provider_message_id=provider_id,
                                )
                                summary.sent_count += 1

                    if _stage_complete_for_invoice(db, invoice, due_stage):
                        advance = _STAGE_ADVANCE.get(due_stage)
                        if advance is not None:
                            invoice.reminder_stage = advance
                            invoice.updated_at = _utc_now()
                            db.add(invoice)
                            db.commit()

                    # Mesmo dia do lançamento: o botão sai logo depois do lembrete.
                    summary.sent_count += await _send_pago_after_launch(
                        db,
                        client,
                        invoice,
                        pacer=pacer,
                        wa_mode=wa_mode,
                        pago=pago,
                    )
                except Exception as exc:  # CR-02: uma fatura ruim não aborta o batch
                    logger.exception("remind batch: invoice %s failed", invoice.id)
                    db.rollback()
                    summary.errors.append(_sanitize_error(str(exc)))

            if min_posts_for_test is not None:
                while pacer.post_count < min_posts_for_test:
                    await _pace_before_post()
                    ok, _, _ = await _try_send_text(
                        client,
                        number="5511999990000",
                        message="pace-test",
                    )
                    await _pace_after_post()
                    if ok:
                        summary.sent_count += 1

            return summary
    finally:
        _send_active = False
