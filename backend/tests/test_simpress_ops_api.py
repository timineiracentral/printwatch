"""Wave 0 RED — OPS-01: campos ops na lista, scope, audit por fatura (fase 20)."""
from __future__ import annotations

import asyncio
from datetime import datetime, timezone
from decimal import Decimal
from typing import Any

from fastapi.testclient import TestClient

from tests.conftest_simpress import FakeZap

CNPJ_DIGITS = "11222333000181"
PHONE = "5531900000000"


def _now() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)


def _seed_invoice(
    db: Any,
    *,
    number: str = "NF-OPS-01",
    cnpj: str = CNPJ_DIGITS,
    with_contact: bool = False,
    launch_today: bool = True,
) -> Any:
    from app.simpress.db.models import Cnpj, CnpjContact, Contact, Invoice
    from app.simpress.services import invoices_service

    now = _now()
    row = Cnpj(cnpj=cnpj, name="Ops API", is_active=True, created_at=now, updated_at=now)
    db.add(row)
    db.flush()
    if with_contact:
        contact = Contact(
            name="Contato Ops", phone=PHONE, is_active=True, created_at=now, updated_at=now
        )
        db.add(contact)
        db.flush()
        db.add(
            CnpjContact(
                cnpj_id=row.id,
                contact_id=contact.id,
                is_active=True,
                created_at=now,
                updated_at=now,
            )
        )
    inv = Invoice(
        cnpj_id=row.id,
        contract_code="CTR-OPS",
        invoice_number=number,
        cnpj=cnpj,
        status="Vencido",
        amount=Decimal("80.00"),
        due_at=datetime(2026, 8, 15),
        reminder_stage="new",
        launch_date=invoices_service._sp_today() if launch_today else None,
        created_at=now,
        updated_at=now,
    )
    db.add(inv)
    db.commit()
    db.refresh(inv)
    return inv


def _audit(db: Any, invoice_id: int, **kw: Any) -> None:
    from app.simpress.services import audit_service

    base = dict(channel="whatsapp", part="text", stage="new", outcome="ok")
    base.update(kw)
    # RED: append_audit ainda não aceita invoice_id (TypeError).
    audit_service.append_audit(db, invoice_id=invoice_id, **base)


def test_invoice_list_exposes_ops_fields(
    simpress_client_on: TestClient, simpress_session: Any
) -> None:
    from app.simpress.services import send_claims

    inv = _seed_invoice(simpress_session)
    send_claims.record_success(
        simpress_session, invoice_id=inv.id, stage="new", contact_id=1, part="text"
    )
    _audit(simpress_session, inv.id, outcome="fail")
    _audit(simpress_session, inv.id, outcome="fail", part="document")

    r = simpress_client_on.get("/api/v1/simpress/invoices")
    assert r.status_code == 200, r.text
    row = next(x for x in r.json() if x["id"] == inv.id)
    assert row["reminder_stage"] == "new"
    assert row["launch_date"] is not None
    assert row["last_send_at"] is not None
    assert row["last_send_stage"] == "new"
    assert row["fail_count"] == 2
    assert row["last_fail_at"] is not None
    assert row["stop_origin"] is None


def test_scope_closed_lists_settled(
    simpress_client_on: TestClient, simpress_session: Any
) -> None:
    inv = _seed_invoice(simpress_session)
    base = "/api/v1/simpress/invoices"
    assert simpress_client_on.post(f"{base}/{inv.id}/settle").status_code == 200

    default_ids = {x["id"] for x in simpress_client_on.get(base).json()}
    assert inv.id not in default_ids

    closed = simpress_client_on.get(f"{base}?scope=closed")
    assert closed.status_code == 200, closed.text
    row = next(x for x in closed.json() if x["id"] == inv.id)
    assert row["stop_origin"] == "admin"

    all_ids = {x["id"] for x in simpress_client_on.get(f"{base}?scope=all").json()}
    assert inv.id in all_ids
    assert simpress_client_on.get(f"{base}?scope=bogus").status_code == 422


def test_stop_origin_soft_pending(
    simpress_client_on: TestClient, simpress_session: Any
) -> None:
    inv = _seed_invoice(simpress_session, number="NF-OPS-SOFT")
    inv.user_paid_pending_recheck = True
    inv.user_paid_at = _now()
    simpress_session.commit()

    r = simpress_client_on.get("/api/v1/simpress/invoices?scope=open")
    assert r.status_code == 200, r.text
    row = next(x for x in r.json() if x["id"] == inv.id)
    assert row["stop_origin"] == "soft"
    assert row["user_paid_at"] is not None


def test_audit_filter_by_invoice(
    simpress_client_on: TestClient, simpress_session: Any
) -> None:
    a = _seed_invoice(simpress_session, number="NF-OPS-A")
    b = _seed_invoice(simpress_session, number="NF-OPS-B", cnpj="11444777000161")
    _audit(simpress_session, a.id)
    _audit(simpress_session, b.id)

    r = simpress_client_on.get(f"/api/v1/simpress/audit?invoice_id={a.id}")
    assert r.status_code == 200, r.text
    rows = r.json()
    assert rows and all(x["invoice_id"] == a.id for x in rows)

    everything = simpress_client_on.get("/api/v1/simpress/audit").json()
    assert {x["invoice_id"] for x in everything} >= {a.id, b.id}


def test_pipeline_audit_rows_carry_invoice_id(
    simpress_client_on: TestClient, simpress_session: Any, monkeypatch: Any
) -> None:
    from sqlalchemy import select

    from app.simpress.db.models import MessageAudit
    from app.simpress.services import send_pipeline

    async def _instant(_s: float) -> None:
        return None

    monkeypatch.setattr(asyncio, "sleep", _instant)
    inv = _seed_invoice(simpress_session, number="NF-OPS-PIPE", with_contact=True)

    asyncio.run(
        send_pipeline.run_remind_batch(
            simpress_session, zap_factory=lambda: FakeZap(), sleep=_instant
        )
    )
    rows = [
        r
        for r in simpress_session.scalars(select(MessageAudit))
        if r.contact_id is not None
    ]
    assert rows, "pipeline deve ter gravado audit por contato"
    assert all(getattr(r, "invoice_id", None) == inv.id for r in rows)


def test_settle_and_resume_append_admin_audit(
    simpress_client_on: TestClient, simpress_session: Any
) -> None:
    inv = _seed_invoice(simpress_session, number="NF-OPS-ADM")
    base = "/api/v1/simpress/invoices"
    assert simpress_client_on.post(f"{base}/{inv.id}/settle").status_code == 200
    assert simpress_client_on.post(f"{base}/{inv.id}/resume").status_code == 200

    r = simpress_client_on.get(f"/api/v1/simpress/audit?invoice_id={inv.id}")
    assert r.status_code == 200, r.text
    rows = r.json()
    assert [x["stage"] for x in rows[:2]] == ["admin_resume", "admin_settle"]
    for x in rows[:2]:
        assert x["channel"] == "admin"
        assert x["part"] == "override"
        assert x["outcome"] == "ok"
