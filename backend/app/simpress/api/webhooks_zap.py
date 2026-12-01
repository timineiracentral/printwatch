"""POST /api/v1/simpress/webhooks/zap — inbound "Pago" autenticado (PAID-03).

D-12 (primeiro contato vence), D-13 (auth por segredo compartilhado + audit
summary-only), D-16 (recheck = dia do clique SP + 7). Soft-stop vive inteiramente
aqui: chama ``paid_service.apply_user_pago`` e nunca purga ZIP nem fecha o portal.

ISO-02: o segredo só existe em env; nunca em modelo, schema de resposta, log ou UI.
"""
from __future__ import annotations

import hmac
import os
from datetime import datetime
from typing import Any
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, Header, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.simpress.config import simpress_settings
from app.simpress.db.models import CnpjContact, Contact, Invoice, MessageAudit, SendClaim
from app.simpress.db.session import get_simpress_db
from app.simpress.phone import normalize_phone
from app.simpress.services import audit_service, paid_service
from app.simpress.services.invoices_service import OPEN_STATUSES

router = APIRouter()

_TZ = ZoneInfo("America/Sao_Paulo")
_HEADER = "X-Simpress-Webhook-Secret"
_INBOUND_STAGE = "pago_inbound"
_INBOUND_PART = "inbound"
# D-11: rótulo do botão. Uma resposta de texto "PAGO" conta igual — o canal Oficial
# pode entregar o clique como quick-reply ou como texto, e o sinal é o mesmo.
_PAGO = "pago"

# Campos aceitos para telefone e rótulo. A amostra do spike 004 é placeholder
# (19-00); quando houver captura real, ajustar aqui — não espalhar o parse.
_PHONE_KEYS = ("from", "number", "phone", "sender")
_LABEL_KEYS = ("text", "label", "title", "body", "message", "content")


def _expected_secret() -> str:
    """Lê do env a cada request — testes trocam o valor com monkeypatch."""
    env = os.environ.get("SIMPRESS_WEBHOOK_SECRET")
    if env is not None:
        return env.strip()
    return simpress_settings.webhook_secret.strip()


def _require_secret(provided: str | None) -> None:
    expected = _expected_secret()
    # Sem segredo configurado a rota fica fechada — nunca aberta por omissão.
    if not expected or not hmac.compare_digest((provided or "").strip(), expected):
        raise HTTPException(status_code=401, detail="unauthorized")


def _first_str(source: Any, keys: tuple[str, ...]) -> str:
    if not isinstance(source, dict):
        return ""
    for key in keys:
        value = source.get(key)
        if isinstance(value, str) and value.strip():
            return value.strip()
    return ""


def _extract_phone(body: dict[str, Any]) -> str:
    raw = _first_str(body, _PHONE_KEYS)
    if not raw:
        for nested_key in ("message", "data", "payload"):
            raw = _first_str(body.get(nested_key), _PHONE_KEYS)
            if raw:
                break
    return normalize_phone(raw)


def _extract_label(body: dict[str, Any]) -> str:
    for nested_key in ("button", "buttonReply", "interactive", "message", "data"):
        label = _first_str(body.get(nested_key), _LABEL_KEYS)
        if label:
            return label
    return _first_str(body, _LABEL_KEYS)


def _extract_message_id(body: dict[str, Any]) -> str | None:
    for key in ("message_id", "messageId", "id", "provider_message_id"):
        value = body.get(key)
        if isinstance(value, str) and value.strip():
            return value.strip()[:128]
    return None


def _find_contact(db: Session, digits: str) -> Contact | None:
    """Casa por telefone normalizado — o banco guarda o formato como cadastrado."""
    if not digits:
        return None
    for contact in db.scalars(select(Contact).where(Contact.is_active.is_(True))):
        if normalize_phone(contact.phone) == digits:
            return contact
    return None


def _bind_invoice(db: Session, contact: Contact) -> Invoice | None:
    """Fatura aberta mais recente do contato; prefere uma já abordada por ele.

    ponytail: teto = ciclo aberto mais recente por contato (Q3 RESOLVED). Sem
    reply-to message id do provider não dá para amarrar o clique à mensagem; se
    o Zap passar a devolver esse id, trocar este heurístico por lookup direto.
    """
    stmt = select(Invoice).where(
        Invoice.status.in_(tuple(OPEN_STATUSES)),
        Invoice.admin_settled.is_(False),
    )
    linked = set(
        db.scalars(
            select(CnpjContact.cnpj_id).where(
                CnpjContact.contact_id == contact.id,
                CnpjContact.is_active.is_(True),
            )
        )
    )
    if linked:
        stmt = stmt.where(Invoice.cnpj_id.in_(linked))
    candidates = list(db.scalars(stmt.order_by(Invoice.id.desc())))
    if not candidates:
        return None
    claimed = set(
        db.scalars(select(SendClaim.invoice_id).where(SendClaim.contact_id == contact.id))
    )
    for inv in candidates:
        if inv.id in claimed:
            return inv
    return candidates[0]


def _already_seen(db: Session, message_id: str | None) -> bool:
    """Replay do mesmo message id não abre ciclo novo (D-15 só vale para Pago novo)."""
    if not message_id:
        return False
    row = db.scalars(
        select(MessageAudit).where(
            MessageAudit.stage == _INBOUND_STAGE,
            MessageAudit.provider_message_id == message_id,
        )
    ).first()
    return row is not None


@router.post("/zap")
def zap_inbound(
    body: dict[str, Any],
    db: Session = Depends(get_simpress_db),
    x_simpress_webhook_secret: str | None = Header(default=None, alias=_HEADER),
) -> dict[str, Any]:
    _require_secret(x_simpress_webhook_secret)

    if _extract_label(body).casefold() != _PAGO:
        return {"ok": True, "applied": False, "reason": "not_pago"}

    digits = _extract_phone(body)
    contact = _find_contact(db, digits)
    if contact is None:
        # Telefone desconhecido não vira soft em fatura alheia e não vira linha de
        # audit — senão qualquer POST autenticado enche a tabela.
        return {"ok": True, "applied": False, "reason": "unknown_contact"}

    message_id = _extract_message_id(body)
    if _already_seen(db, message_id):
        return {"ok": True, "applied": False, "reason": "replay"}

    inv = _bind_invoice(db, contact)
    if inv is None:
        return {"ok": True, "applied": False, "reason": "no_open_invoice"}

    paid_service.apply_user_pago(
        db,
        inv,
        contact_id=contact.id,
        click_day_sp=datetime.now(_TZ).date(),
    )
    audit_service.append_audit(
        db,
        channel="whatsapp",
        part=_INBOUND_PART,
        stage=_INBOUND_STAGE,
        outcome="ok",
        contact_id=contact.id,
        contact_name=contact.name,
        contact_phone=digits,
        provider_message_id=message_id,
        invoice_id=inv.id,
    )
    return {"ok": True, "applied": True, "invoice_id": inv.id}
