"""Cliente async httpx para ZapResponder (CAD-02, D-14)."""
from __future__ import annotations

from typing import Any

import httpx

from app.simpress.config import simpress_settings


class ZapNotConnected(Exception):
    """Sessão WhatsApp indisponível ou desconectada."""


class ZapSendError(Exception):
    """Falha HTTP ou resposta de erro do provider."""


class ZapResponderClient:
    """POST text/document via Bearer — sessão fixa em env (sem auto-pick)."""

    def __init__(self) -> None:
        api_key = simpress_settings.zap_api_key.strip()
        session_id = simpress_settings.zap_session_id.strip()
        if not api_key:
            raise RuntimeError("ZAP_API_KEY não configurada")
        if not session_id:
            raise RuntimeError("ZAP_SESSION_ID não configurada")
        self._session_id = session_id
        self._client = httpx.AsyncClient(
            base_url=simpress_settings.zap_base_url.rstrip("/"),
            headers={
                "Authorization": f"Bearer {api_key}",
                "Accept": "application/json",
                "Content-Type": "application/json",
            },
            timeout=60.0,
        )

    async def __aenter__(self) -> ZapResponderClient:
        return self

    async def __aexit__(self, *args: Any) -> None:
        await self.close()

    async def close(self) -> None:
        await self._client.aclose()

    async def is_connected(self) -> bool:
        r = await self._client.get(f"/api/whatsapp/{self._session_id}")
        if r.status_code >= 400:
            return False
        data = r.json() or {}
        sess = data.get("sessao") or {}
        if isinstance(sess, dict) and (
            sess.get("status") == "CONECTADO" or bool(sess.get("isConected"))
        ):
            return True
        # WhatsApp Oficial (Meta): GET sessão QR devolve sessao=false; canal vivo
        # se a lista de templates responder 200 com array (mesmo vazio).
        # ponytail: teto = health via templates; se Meta mudar o endpoint, cair
        # no gate D-14 até alinhar com um probe oficial dedicado.
        tr = await self._client.get(f"/api/whatsapp/templates/{self._session_id}")
        if tr.status_code >= 400:
            return False
        tdata = tr.json() if tr.content else {}
        return isinstance(tdata, dict) and isinstance(tdata.get("templates"), list)

    async def send_text(
        self,
        *,
        number: str,
        message: str,
        **extra: Any,
    ) -> dict[str, Any]:
        return await self._send(
            {
                "type": "text",
                "number": number,
                "message": message,
                "showInChat": True,
                **extra,
            }
        )

    async def send_document(
        self,
        *,
        number: str,
        url: str,
        file_name: str,
        **extra: Any,
    ) -> dict[str, Any]:
        return await self._send(
            {
                "type": "document",
                "number": number,
                "url": url,
                "file_name": file_name,
                **extra,
            }
        )

    async def send_template(
        self,
        *,
        number: str,
        template_name: str,
        language: str = "pt_BR",
        variables: dict[str, Any] | None = None,
        **extra: Any,
    ) -> dict[str, Any]:
        """WhatsApp Oficial (Meta): type=template — freeform text/doc não entrega."""
        payload: dict[str, Any] = {
            "type": "template",
            "number": number,
            "template_name": template_name,
            "language": language,
            "showInChat": True,
            **extra,
        }
        if variables:
            payload["variables"] = variables
        return await self._send(payload)

    async def list_templates(self) -> list[dict[str, Any]]:
        """Catálogo Meta da sessão. Lista vazia em qualquer falha — quem chama decide."""
        r = await self._client.get(f"/api/whatsapp/templates/{self._session_id}")
        if r.status_code >= 400:
            return []
        data = r.json() if r.content else {}
        items = data.get("templates") if isinstance(data, dict) else None
        if not isinstance(items, list):
            return []
        return [t for t in items if isinstance(t, dict)]

    async def send_buttons(
        self,
        *,
        number: str,
        template_name: str = "",
        language: str | None = None,
        variables: dict[str, Any] | None = None,
        **extra: Any,
    ) -> dict[str, Any]:
        """Confirmação "Pago" — no canal Oficial o botão vive em template APPROVED.

        O spike 004 provou que o provider QR (uazapi) rejeita ``type: buttons``
        em todas as variantes, então não há caminho freeform: sem template
        configurado isto falha alto em vez de postar um shape que não entrega.
        """
        name = (template_name or simpress_settings.zap_template_pago).strip()
        if not name:
            raise ZapSendError("ZAP_TEMPLATE_PAGO não configurado")
        return await self.send_template(
            number=number,
            template_name=name,
            language=language or simpress_settings.zap_template_lang,
            variables=variables,
            **extra,
        )

    async def detect_channel(self) -> str:
        """Retorna ``qr``, ``oficial`` ou ``none``."""
        r = await self._client.get(f"/api/whatsapp/{self._session_id}")
        if r.status_code < 400:
            data = r.json() or {}
            sess = data.get("sessao") or {}
            if isinstance(sess, dict) and (
                sess.get("status") == "CONECTADO" or bool(sess.get("isConected"))
            ):
                return "qr"
        tr = await self._client.get(f"/api/whatsapp/templates/{self._session_id}")
        if tr.status_code >= 400:
            return "none"
        tdata = tr.json() if tr.content else {}
        if isinstance(tdata, dict) and isinstance(tdata.get("templates"), list):
            return "oficial"
        return "none"

    async def _send(self, payload: dict[str, Any]) -> dict[str, Any]:
        r = await self._client.post(
            f"/api/whatsapp/message/{self._session_id}",
            json=payload,
        )
        data: dict[str, Any] = {}
        if r.content:
            try:
                parsed = r.json()
                if isinstance(parsed, dict):
                    data = parsed
            except ValueError:
                pass
        if r.status_code >= 400 or data.get("error") is True:
            raise ZapSendError(f"zap send failed: HTTP {r.status_code}")
        # Oficial devolve wamid em data.id; sessões QR antigas aninham em response.response.id
        provider_id = data.get("id")
        if not provider_id:
            nested = data.get("response")
            if isinstance(nested, dict):
                inner = nested.get("response")
                if isinstance(inner, dict):
                    provider_id = inner.get("id")
        return {
            "error": False,
            "status": r.status_code,
            "id": provider_id,
            "raw": data,
        }
