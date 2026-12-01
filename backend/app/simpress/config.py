import os


def _truthy(value: str | None) -> bool:
    return (value or "").strip().lower() in ("1", "true", "yes")


class SimpressSettings:
    enabled: bool = _truthy(os.environ.get("SIMPRESS_ENABLED", "true"))
    db_path: str = os.environ.get("SIMPRESS_DB_PATH", "/app/data/simpress.db")
    public_base_url: str = os.environ.get("PUBLIC_BASE_URL", "")
    docs_path: str = os.environ.get("SIMPRESS_DOCS_PATH", "/app/data/simpress_docs")
    timezone: str = "America/Sao_Paulo"
    sync_hour: int = 8
    # ISO-02: env readers only — never persisted on models
    email: str = os.environ.get("SIMPRESS_EMAIL", "")
    password: str = os.environ.get("SIMPRESS_PASSWORD", "")
    zap_api_key: str = os.environ.get("ZAP_API_KEY", "")
    zap_session_id: str = os.environ.get("ZAP_SESSION_ID", "")
    zap_base_url: str = os.environ.get(
        "ZAP_BASE_URL", "https://api.zapresponder.com.br"
    )
    # auto|oficial|qr — auto: templates listáveis ⇒ oficial; senão QR CONECTADO
    zap_whatsapp_mode: str = (
        os.environ.get("ZAP_WHATSAPP_MODE", "auto").strip().lower() or "auto"
    )
    # Nome do template Meta APPROVED para lembrete (obrigatório no modo oficial)
    zap_template_remind: str = os.environ.get("ZAP_TEMPLATE_REMIND", "").strip()
    zap_template_lang: str = (
        os.environ.get("ZAP_TEMPLATE_LANG", "pt_BR").strip() or "pt_BR"
    )
    # Template Meta com botão QUICK_REPLY "Pago" (PAID-03/04). Vazio = confirmação
    # por botão desligada: o pipeline não envia e o recheck +7d não roda.
    zap_template_pago: str = os.environ.get("ZAP_TEMPLATE_PAGO", "").strip()
    # CTA URL dinâmica no Meta (…/docs/{{1}}); envia só o token em variables.buttons
    zap_template_button_dynamic: bool = _truthy(
        os.environ.get("ZAP_TEMPLATE_BUTTON_DYNAMIC", "false")
    )
    # Destinatário único de smoke/dev (DDI+DDD+número); não usado pelo cron
    zap_phone_test: str = os.environ.get("ZAP_PHONE_TEST", "").strip()
    # ISO-02: webhook auth secret — env only, never on Invoice/schemas/UI
    webhook_secret: str = os.environ.get("SIMPRESS_WEBHOOK_SECRET", "")


simpress_settings = SimpressSettings()
