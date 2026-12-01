"""Wave 0 RED — CR-01 (launch_date NULL) e CR-02 (CNPJ inativo aborta batch), fase 20."""
from __future__ import annotations

import asyncio
from datetime import datetime, timedelta, timezone
from decimal import Decimal
from typing import Any

from fastapi.testclient import TestClient

from tests.conftest_simpress import FakeZap, portal_row

CNPJ_A = "11222333000181"
CNPJ_B = "11444777000161"


def _now() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)


def _cnpj(db: Any, digits: str) -> Any:
    from app.simpress.db.models import Cnpj

    now = _now()
    row = Cnpj(cnpj=digits, name=f"Gap {digits[-4:]}", is_active=True, created_at=now, updated_at=now)
    db.add(row)
    db.commit()
    db.refresh(row)
    return row


def _invoice(db: Any, cnpj: Any, number: str, *, launch: Any, due: datetime) -> Any:
    from app.simpress.db.models import Invoice

    now = _now()
    inv = Invoice(
        cnpj_id=cnpj.id,
        contract_code="CTR001",
        invoice_number=number,
        cnpj=cnpj.cnpj,
        status="Vencido",
        amount=Decimal("90.00"),
        due_at=due,
        reminder_stage="new",
        launch_date=launch,
        created_at=now,
        updated_at=now,
    )
    db.add(inv)
    db.commit()
    db.refresh(inv)
    return inv


def test_cr01_upsert_fills_null_launch_date(
    simpress_client_on: TestClient, simpress_session: Any
) -> None:
    from app.simpress.services import invoices_service

    cnpj = _cnpj(simpress_session, CNPJ_A)
    inv = _invoice(simpress_session, cnpj, "NF-001", launch=None, due=datetime(2026, 8, 15))
    out = invoices_service.upsert_open_invoice(
        simpress_session, cnpj.id, CNPJ_A, portal_row(cnpj=CNPJ_A)
    )
    assert out.id == inv.id
    assert out.launch_date == invoices_service._sp_today()


def test_cr01_upsert_keeps_existing_launch_date(
    simpress_client_on: TestClient, simpress_session: Any
) -> None:
    from app.simpress.services import invoices_service

    cnpj = _cnpj(simpress_session, CNPJ_A)
    old = invoices_service._sp_today() - timedelta(days=6)
    _invoice(simpress_session, cnpj, "NF-001", launch=old, due=datetime(2026, 8, 15))
    out = invoices_service.upsert_open_invoice(
        simpress_session, cnpj.id, CNPJ_A, portal_row(cnpj=CNPJ_A)
    )
    assert out.launch_date == old


def test_cr02_inactive_cnpj_does_not_starve_batch(
    simpress_client_on: TestClient, simpress_session: Any, monkeypatch: Any
) -> None:
    from app.simpress.schemas.contact import ContactCreate
    from app.simpress.services import (
        cnpjs_service,
        contacts_service,
        invoices_service,
        links_service,
        send_pipeline,
    )

    async def _instant(_s: float) -> None:
        return None

    monkeypatch.setattr(asyncio, "sleep", _instant)
    today = invoices_service._sp_today()
    a = _cnpj(simpress_session, CNPJ_A)
    b = _cnpj(simpress_session, CNPJ_B)
    contact_a = contacts_service.create_contact(
        simpress_session, ContactCreate(name="Contato A", phone="5531900000001")
    )
    contact_b = contacts_service.create_contact(
        simpress_session, ContactCreate(name="Contato B", phone="5531900000002")
    )
    links_service.replace_links(simpress_session, a.id, [contact_a.id])
    links_service.replace_links(simpress_session, b.id, [contact_b.id])
    # A tem due_at mais antigo → vem primeiro na iteração.
    _invoice(simpress_session, a, "NF-A", launch=today, due=datetime(2026, 1, 1))
    _invoice(simpress_session, b, "NF-B", launch=today, due=datetime(2026, 8, 15))
    cnpjs_service.soft_delete_cnpj(simpress_session, a.id)

    zap = FakeZap()
    summary = asyncio.run(
        send_pipeline.run_remind_batch(
            simpress_session, zap_factory=lambda: zap, sleep=_instant
        )
    )
    assert summary.aborted is False
    assert summary.sent_count >= 1
    sent_to = {c["number"] for c in zap.text_calls + zap.document_calls}
    assert "5531900000001" not in sent_to
