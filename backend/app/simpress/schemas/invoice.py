"""Schemas Pydantic para /api/v1/simpress/invoices (SYNC-02)."""
from __future__ import annotations

from datetime import date, datetime
from decimal import Decimal
from typing import Optional

from pydantic import BaseModel, ConfigDict, computed_field


class InvoiceRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    cnpj: str
    invoice_number: str
    status: str
    amount: Decimal
    issued_at: Optional[datetime] = None
    due_at: Optional[datetime] = None
    reference: Optional[str] = None
    has_zip: bool = False
    admin_settled: bool = False
    user_paid_pending_recheck: bool = False
    recheck_after: Optional[date] = None
    reminder_stage: str = "new"
    launch_date: Optional[date] = None
    user_paid_at: Optional[datetime] = None
    last_send_at: Optional[datetime] = None
    last_send_stage: Optional[str] = None
    fail_count: int = 0
    last_fail_at: Optional[datetime] = None

    @computed_field  # type: ignore[prop-decorator]
    @property
    def stop_origin(self) -> Optional[str]:
        if self.portal_paid:
            return "portal"
        if self.admin_settled:
            return "admin"
        if self.user_paid_pending_recheck:
            return "soft"
        return None

    @computed_field  # type: ignore[prop-decorator]
    @property
    def portal_paid(self) -> bool:
        """Derived from CLOSED portal status — not a DB column (D-04)."""
        return self.status in {"Pago", "Cancelado"}
