"""API listagem de faturas abertas + settle/resume admin (SYNC-02, PAID-02)."""
from __future__ import annotations

from typing import Literal, Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from app.simpress.db.models import Invoice
from app.simpress.db.session import get_simpress_db
from app.simpress.schemas.invoice import InvoiceRead
from app.simpress.services import audit_service, invoices_service, paid_service
from app.simpress.services.invoices_service import OPEN_STATUSES

router = APIRouter()


def _invoice_read(row: Invoice, ops: Optional[dict] = None) -> InvoiceRead:
    return InvoiceRead(
        id=row.id,
        cnpj=row.cnpj,
        invoice_number=row.invoice_number,
        status=row.status,
        amount=row.amount,
        issued_at=row.issued_at,
        due_at=row.due_at,
        reference=row.reference,
        has_zip=row.zip_token is not None,
        admin_settled=bool(row.admin_settled),
        user_paid_pending_recheck=bool(row.user_paid_pending_recheck),
        recheck_after=row.recheck_after,
        reminder_stage=row.reminder_stage,
        launch_date=row.launch_date,
        user_paid_at=row.user_paid_at,
        **(ops or {}),
    )


def _get_invoice_or_404(db: Session, invoice_id: int) -> Invoice:
    inv = db.get(Invoice, invoice_id)
    if inv is None:
        raise HTTPException(status_code=404, detail="invoice not found")
    return inv


@router.get("", response_model=list[InvoiceRead])
def list_invoices(
    q: Optional[str] = Query(None),
    scope: Literal["open", "closed", "all"] = Query("open"),
    db: Session = Depends(get_simpress_db),
) -> list[InvoiceRead]:
    rows = invoices_service.list_invoices(db, q=q, scope=scope)
    ops = invoices_service.ops_summary(db, [r.id for r in rows])
    return [_invoice_read(row, ops.get(row.id)) for row in rows]


@router.post("/{invoice_id}/settle", response_model=InvoiceRead)
def settle_invoice(
    invoice_id: int,
    db: Session = Depends(get_simpress_db),
) -> InvoiceRead:
    inv = _get_invoice_or_404(db, invoice_id)
    paid_service.admin_settle(db, inv)
    audit_service.append_audit(
        db, channel="admin", part="override", stage="admin_settle",
        outcome="ok", invoice_id=inv.id,
    )
    return _invoice_read(inv, invoices_service.ops_summary(db, [inv.id]).get(inv.id))


@router.post("/{invoice_id}/resume", response_model=InvoiceRead)
def resume_invoice(
    invoice_id: int,
    db: Session = Depends(get_simpress_db),
) -> InvoiceRead:
    inv = _get_invoice_or_404(db, invoice_id)
    if inv.status not in OPEN_STATUSES:
        raise HTTPException(status_code=409, detail="portal already closed")
    paid_service.admin_resume(db, inv)
    audit_service.append_audit(
        db, channel="admin", part="override", stage="admin_resume",
        outcome="ok", invoice_id=inv.id,
    )
    return _invoice_read(inv, invoices_service.ops_summary(db, [inv.id]).get(inv.id))
