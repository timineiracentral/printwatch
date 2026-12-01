"""Modo WhatsApp Oficial: template único cobre text+document claims."""
from __future__ import annotations

import asyncio
from typing import Any

from tests.conftest_simpress import FakeZap, PUBLIC_BASE_URL_TEST


def _send_pipeline():
    from app.simpress.services import send_pipeline

    return send_pipeline


def test_oficial_aborts_without_template_name(
    simpress_session: Any, monkeypatch: Any
) -> None:
    sp = _send_pipeline()
    monkeypatch.setattr(sp.simpress_settings, "zap_whatsapp_mode", "oficial", raising=False)
    monkeypatch.setattr(sp.simpress_settings, "zap_template_remind", "", raising=False)
    zap = FakeZap(channel="oficial")
    summary = asyncio.run(sp.run_remind_batch(simpress_session, zap_factory=lambda: zap))
    assert summary.aborted is True
    assert zap.template_calls == []
    assert zap.text_calls == []


def test_oficial_sends_template_and_claims_both_parts(
    simpress_session: Any, monkeypatch: Any
) -> None:
    sp = _send_pipeline()
    monkeypatch.setattr(sp.simpress_settings, "zap_whatsapp_mode", "oficial", raising=False)
    monkeypatch.setattr(
        sp.simpress_settings, "zap_template_remind", "printwatch_fatura_lembrete", raising=False
    )
    monkeypatch.setattr(
        sp.simpress_settings, "zap_template_lang", "pt_BR", raising=False
    )
    monkeypatch.setenv("PUBLIC_BASE_URL", PUBLIC_BASE_URL_TEST)
    zap = FakeZap(channel="oficial")
    summary = asyncio.run(
        sp.run_remind_batch(
            simpress_session, zap_factory=lambda: zap, sleep=lambda _s: asyncio.sleep(0)
        )
    )
    assert summary.aborted is False
    assert summary.sent_count >= 1
    assert len(zap.template_calls) >= 1
    assert zap.text_calls == []
    assert zap.document_calls == []
    call = zap.template_calls[0]
    assert call["template_name"] == "printwatch_fatura_lembrete"
    vars_ = call["variables"]
    assert "body_text" in vars_
    assert "header_document" in vars_
    assert vars_["buttons"][0]["type"] == "URL"
    assert vars_["buttons"][0]["content"][0]["value"].startswith(PUBLIC_BASE_URL_TEST)
