"""Template de Pago: contagem de variáveis lida do catálogo Meta (PAID-03).

A Meta recusa o envio (#100) quando a contagem de `body_text` não bate com o
template, e o wrapper Zap só aceita `body_text` posicional — daí os dois casos
de recusa aqui.
"""
from __future__ import annotations

from decimal import Decimal
from types import SimpleNamespace
from typing import Any

import asyncio

import pytest

from app.simpress.services import send_pipeline as sp


def _template(text: str, *, name: str = "printwatch_fatura_pago") -> dict[str, Any]:
    return {
        "name": name,
        "status": "APPROVED",
        "components": [
            {"type": "BODY", "text": text},
            {"type": "BUTTONS", "buttons": [{"type": "QUICK_REPLY", "text": "Pago"}]},
        ],
    }


def _invoice() -> SimpleNamespace:
    return SimpleNamespace(
        id=1,
        invoice_number="NF-77",
        amount=Decimal("1234.50"),
        due_at=None,
        reference="11/2026",
    )


def test_counts_positional_placeholders() -> None:
    body = sp.body_placeholders(_template("Oi, {{1}}! Fatura {{2}} paga?"))
    assert body.slots == 2
    assert body.named == ()


def test_counts_by_highest_index_not_occurrences() -> None:
    """`{{1}}` repetido não vira duas variáveis; o que conta é o maior índice."""
    body = sp.body_placeholders(_template("{{1}}, a fatura {{2}} é sua, {{1}}. {{3}}"))
    assert body.slots == 3


def test_template_without_variables_has_zero_slots() -> None:
    body = sp.body_placeholders(_template("Já pagou a fatura? Toque em Pago."))
    assert body.slots == 0
    assert body.named == ()


def test_named_placeholders_are_reported() -> None:
    body = sp.body_placeholders(_template("Olá, {{name}}! Fatura {{invoice}}."))
    assert body.named == ("name", "invoice")
    assert body.slots == 0


def test_missing_body_component_is_zero() -> None:
    assert sp.body_placeholders({"name": "x", "components": []}).slots == 0
    assert sp.body_placeholders({}).slots == 0


def test_variables_match_requested_slots() -> None:
    inv = _invoice()
    assert sp.pago_template_variables(contact_name="Ana", invoice=inv, slots=2) == {
        "body_text": ["Ana", "NF-77"]
    }
    assert sp.pago_template_variables(contact_name="Ana", invoice=inv, slots=1) == {
        "body_text": ["Ana"]
    }


def test_variables_pad_when_template_wants_more_than_we_have() -> None:
    values = sp.pago_template_variables(
        contact_name="Ana", invoice=_invoice(), slots=7
    )["body_text"]
    assert len(values) == 7
    assert values[:3] == ["Ana", "NF-77", "1234.50"]
    assert values[-2:] == ["", ""]


def test_no_variables_when_template_has_none() -> None:
    assert sp.pago_template_variables(
        contact_name="Ana", invoice=_invoice(), slots=0
    ) == {}


def test_empty_contact_name_falls_back() -> None:
    values = sp.pago_template_variables(
        contact_name="", invoice=_invoice(), slots=1
    )["body_text"]
    assert values == ["cliente"]


def test_find_template_by_name() -> None:
    catalog = [_template("{{1}}", name="outro"), _template("{{1}} {{2}}")]
    found = sp.find_template(catalog, "printwatch_fatura_pago")
    assert found is not None
    assert sp.body_placeholders(found).slots == 2
    assert sp.find_template(catalog, "nao_existe") is None


class _Client:
    def __init__(self, catalog: list[dict[str, Any]] | None, *, raises: bool = False):
        self._catalog = catalog
        self._raises = raises

    async def list_templates(self) -> list[dict[str, Any]]:
        if self._raises:
            raise RuntimeError("provider fora do ar")
        return self._catalog or []


def _audit_reasons(db: Any) -> list[str]:
    from app.simpress.services import audit_service

    return [
        row.contact_name
        for row in audit_service.list_audit(db, limit=50)
        if row.stage == sp.PAGO_STAGE and row.part == "batch"
    ]


def test_slots_resolved_from_catalog(
    simpress_session: Any, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(
        sp.simpress_settings, "zap_template_pago", "printwatch_fatura_pago"
    )
    pago = sp.PagoTemplate(simpress_session, _Client([_template("{{1}} {{2}} {{3}}")]))
    assert asyncio.run(pago.slots()) == 3
    assert _audit_reasons(simpress_session) == []


def test_slots_none_without_env(
    simpress_session: Any, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(sp.simpress_settings, "zap_template_pago", "")
    pago = sp.PagoTemplate(simpress_session, _Client([_template("{{1}}")]))
    assert asyncio.run(pago.slots()) is None
    # Confirmação desligada não é falha — não polui o audit.
    assert _audit_reasons(simpress_session) == []


def test_refuses_and_audits_when_template_absent(
    simpress_session: Any, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(
        sp.simpress_settings, "zap_template_pago", "printwatch_fatura_pago"
    )
    pago = sp.PagoTemplate(simpress_session, _Client([]))
    assert asyncio.run(pago.slots()) is None
    assert "zap_pago_template_missing" in _audit_reasons(simpress_session)


def test_refuses_named_param_template(
    simpress_session: Any, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(
        sp.simpress_settings, "zap_template_pago", "printwatch_fatura_pago"
    )
    pago = sp.PagoTemplate(simpress_session, _Client([_template("Olá, {{nome}}!")]))
    assert asyncio.run(pago.slots()) is None
    assert "zap_pago_template_named_params" in _audit_reasons(simpress_session)


def test_refuses_when_catalog_unreachable(
    simpress_session: Any, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(
        sp.simpress_settings, "zap_template_pago", "printwatch_fatura_pago"
    )
    pago = sp.PagoTemplate(simpress_session, _Client(None, raises=True))
    assert asyncio.run(pago.slots()) is None
    assert "zap_pago_catalog_unavailable" in _audit_reasons(simpress_session)


def test_catalog_fetched_once_per_batch(
    simpress_session: Any, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(
        sp.simpress_settings, "zap_template_pago", "printwatch_fatura_pago"
    )
    calls = {"n": 0}

    class Counting(_Client):
        async def list_templates(self) -> list[dict[str, Any]]:
            calls["n"] += 1
            return [_template("{{1}} {{2}}")]

    pago = sp.PagoTemplate(simpress_session, Counting(None))
    assert asyncio.run(pago.slots()) == 2
    assert asyncio.run(pago.slots()) == 2
    assert calls["n"] == 1
