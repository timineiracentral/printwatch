"""is_connected reconhece WhatsApp Oficial quando sessao QR é false."""
from __future__ import annotations

import asyncio
from typing import Any
from unittest.mock import AsyncMock, MagicMock

from app.simpress.clients import zapresponder as zr


def test_is_connected_true_for_oficial_templates(monkeypatch: Any) -> None:
    monkeypatch.setattr(zr.simpress_settings, "zap_api_key", "test-key", raising=False)
    monkeypatch.setattr(zr.simpress_settings, "zap_session_id", "dept-oficial", raising=False)
    monkeypatch.setattr(
        zr.simpress_settings, "zap_base_url", "https://api.example.test", raising=False
    )

    client = zr.ZapResponderClient()

    async def fake_get(url: str, *args: Any, **kwargs: Any) -> MagicMock:
        resp = MagicMock()
        if url.endswith("/api/whatsapp/dept-oficial"):
            resp.status_code = 200
            resp.json.return_value = {"error": False, "sessao": False}
            resp.content = b"{}"
            return resp
        if "templates" in url:
            resp.status_code = 200
            resp.json.return_value = {"templates": [{"name": "hello"}]}
            resp.content = b"{}"
            return resp
        raise AssertionError(url)

    client._client.get = AsyncMock(side_effect=fake_get)  # type: ignore[method-assign]
    client._client.aclose = AsyncMock()
    assert asyncio.run(client.is_connected()) is True
    asyncio.run(client.close())


def test_is_connected_false_when_oficial_templates_fail(monkeypatch: Any) -> None:
    monkeypatch.setattr(zr.simpress_settings, "zap_api_key", "test-key", raising=False)
    monkeypatch.setattr(zr.simpress_settings, "zap_session_id", "dept-x", raising=False)
    monkeypatch.setattr(
        zr.simpress_settings, "zap_base_url", "https://api.example.test", raising=False
    )
    client = zr.ZapResponderClient()

    async def fake_get(url: str, *args: Any, **kwargs: Any) -> MagicMock:
        resp = MagicMock()
        if "templates" in url:
            resp.status_code = 401
            resp.json.return_value = {"error": True}
            resp.content = b"{}"
            return resp
        resp.status_code = 200
        resp.json.return_value = {"sessao": False}
        resp.content = b"{}"
        return resp

    client._client.get = AsyncMock(side_effect=fake_get)  # type: ignore[method-assign]
    client._client.aclose = AsyncMock()
    assert asyncio.run(client.is_connected()) is False
    asyncio.run(client.close())
