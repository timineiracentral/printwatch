"""Regras de fatura Simpress — upsert, lista aberta, fechamento (SYNC-02)."""
from __future__ import annotations

from datetime import date, datetime
from decimal import Decimal
from typing import Any, Optional
from zoneinfo import ZoneInfo

from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.simpress.db.models import Invoice, MessageAudit, SendClaim
from app.simpress.services import document_store

OPEN_STATUSES = frozenset({"Vencido", "A Vencer"})
CLOSED_STATUSES = frozenset({"Pago", "Cancelado"})
_STATUS_BY_CODE = {1: "Vencido", 2: "A Vencer", 3: "Pago", 4: "Cancelado"}
_TZ = ZoneInfo("America/Sao_Paulo")
# Formatos pt-BR do portal — tentados antes do ISO (dd/MM/yyyy não é ISO)
_BR_DATE_FORMATS = ("%d/%m/%Y", "%d/%m/%Y %H:%M:%S", "%d/%m/%Y %H:%M")


def _utc_now() -> datetime:
    from datetime import timezone

    return datetime.now(timezone.utc).replace(tzinfo=None)


def _sp_today() -> date:
    from datetime import timezone

    return datetime.now(timezone.utc).astimezone(_TZ).date()


def _parse_dt(value: Any) -> datetime | None:
    """Aceita ISO-8601 e o formato pt-BR dd/MM/yyyy devolvido pelo portal.

    O portal Simpress devolve ``dataEmissao``/``dataVencimento`` como
    ``"15/12/2026"`` — ``fromisoformat`` falha nesse formato e antes isso
    zerava silenciosamente ``issued_at``/``due_at``.
    """
    if value is None or value == "":
        return None
    if isinstance(value, datetime):
        return value.replace(tzinfo=None) if value.tzinfo else value
    text = str(value).strip()
    if not text:
        return None
    for fmt in _BR_DATE_FORMATS:
        try:
            return datetime.strptime(text, fmt)
        except ValueError:
            continue
    try:
        dt = datetime.fromisoformat(text.replace("Z", "+00:00"))
        return dt.replace(tzinfo=None) if dt.tzinfo else dt
    except ValueError:
        return None


def _normalize_status(raw: Any) -> str | None:
    if raw is None or isinstance(raw, bool):
        return None
    if isinstance(raw, int):
        return _STATUS_BY_CODE.get(raw)
    text = str(raw).strip()
    if text in OPEN_STATUSES or text in CLOSED_STATUSES:
        return text
    if text.isdigit():
        return _STATUS_BY_CODE.get(int(text))
    return None


def _portal_keys(row: dict[str, Any]) -> tuple[str, str]:
    contract = row.get("contrato") or {}
    code = contract.get("codigoContrato")
    nota = row.get("numeroNota")
    if not code or not nota:
        raise ValueError("portal row sem contrato/nota")
    return str(code), str(nota)


def _find_invoice(db: Session, contract_code: str, invoice_number: str) -> Invoice | None:
    return db.scalars(
        select(Invoice).where(
            Invoice.contract_code == contract_code,
            Invoice.invoice_number == invoice_number,
        )
    ).first()


def upsert_open_invoice(db: Session, cnpj_id: int, cnpj_digits: str, row: dict[str, Any]) -> Invoice:
    status = _normalize_status(row.get("statusPagamento"))
    if status not in OPEN_STATUSES:
        raise ValueError("status não aberto")
    contract_code, invoice_number = _portal_keys(row)
    now = _utc_now()
    inv = _find_invoice(db, contract_code, invoice_number)
    amount = Decimal(str(row.get("valor") or 0))
    if inv is None:
        inv = Invoice(
            cnpj_id=cnpj_id,
            contract_code=contract_code,
            invoice_number=invoice_number,
            cnpj=cnpj_digits,
            status=status,
            amount=amount,
            issued_at=_parse_dt(row.get("dataEmissao")),
            due_at=_parse_dt(row.get("dataVencimento")),
            reference=(str(row["referencia"]).strip() if row.get("referencia") else None),
            zip_token=None,
            reminder_stage="new",
            launch_date=_sp_today(),
            created_at=now,
            updated_at=now,
        )
        db.add(inv)
    else:
        inv.cnpj_id = cnpj_id
        inv.cnpj = cnpj_digits
        inv.status = status
        inv.amount = amount
        inv.issued_at = _parse_dt(row.get("dataEmissao"))
        inv.due_at = _parse_dt(row.get("dataVencimento"))
        inv.reference = (
            str(row["referencia"]).strip() if row.get("referencia") else None
        )
        if inv.launch_date is None:  # CR-01: fatura legada entra na cadência
            inv.launch_date = _sp_today()
        inv.updated_at = now
    db.commit()
    db.refresh(inv)
    return inv


def mark_closed_and_purge_zip(db: Session, row: dict[str, Any], status: str) -> Invoice | None:
    if status not in CLOSED_STATUSES:
        raise ValueError("status fechado inválido")
    contract_code, invoice_number = _portal_keys(row)
    inv = _find_invoice(db, contract_code, invoice_number)
    if inv is None:
        return None
    inv.status = status
    issued = _parse_dt(row.get("dataEmissao"))
    due = _parse_dt(row.get("dataVencimento"))
    if issued is not None:
        inv.issued_at = issued
    if due is not None:
        inv.due_at = due
    inv.updated_at = _utc_now()
    document_store.delete_zip(db, inv)
    db.refresh(inv)
    return inv


def list_open_invoices(db: Session, q: Optional[str] = None) -> list[Invoice]:
    # D-07/D-08: exclude admin_settled; soft-pending stays on open list
    stmt = (
        select(Invoice)
        .where(
            Invoice.status.in_(tuple(OPEN_STATUSES)),
            Invoice.admin_settled.is_(False),
        )
        .order_by(Invoice.due_at.asc().nullslast(), Invoice.invoice_number.asc())
    )
    if q:
        term = f"%{q.strip()}%"
        stmt = stmt.where(
            or_(Invoice.cnpj.ilike(term), Invoice.invoice_number.ilike(term))
        )
    return list(db.scalars(stmt))


def list_invoices(db: Session, q: Optional[str] = None, scope: str = "open") -> list[Invoice]:
    if scope == "open":
        return list_open_invoices(db, q=q)
    stmt = select(Invoice).order_by(
        Invoice.due_at.asc().nullslast(), Invoice.invoice_number.asc()
    ).limit(500)  # ponytail: teto fixo, sem paginação; se a base passar disso, paginar
    if scope == "closed":
        stmt = stmt.where(
            or_(Invoice.status.in_(tuple(CLOSED_STATUSES)), Invoice.admin_settled.is_(True))
        )
    if q:
        term = f"%{q.strip()}%"
        stmt = stmt.where(or_(Invoice.cnpj.ilike(term), Invoice.invoice_number.ilike(term)))
    return list(db.scalars(stmt))


def ops_summary(db: Session, invoice_ids: list[int]) -> dict[int, dict[str, Any]]:
    if not invoice_ids:
        return {}
    out: dict[int, dict[str, Any]] = {}
    # ponytail: coluna "bare" com max() devolve o stage da linha mais recente só no SQLite
    for iid, at, stage in db.execute(
        select(SendClaim.invoice_id, func.max(SendClaim.created_at), SendClaim.stage)
        .where(SendClaim.invoice_id.in_(invoice_ids))
        .group_by(SendClaim.invoice_id)
    ):
        out.setdefault(iid, {}).update(last_send_at=at, last_send_stage=stage)
    for iid, n, at in db.execute(
        select(MessageAudit.invoice_id, func.count(), func.max(MessageAudit.created_at))
        .where(MessageAudit.invoice_id.in_(invoice_ids), MessageAudit.outcome == "fail")
        .group_by(MessageAudit.invoice_id)
    ):
        out.setdefault(iid, {}).update(fail_count=n, last_fail_at=at)
    return out
