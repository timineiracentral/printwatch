"""Recheck +7d do botão "Pago" (PAID-04, D-14..D-17).

Quem confirmou no WhatsApp mas segue aberto no portal recebe o botão de novo
depois de 7 dias. Caminho separado do drip: nunca manda texto nem documento, e
nunca mexe em ``confirm_cycle`` — o dono único do incremento é
``paid_service.apply_user_pago``.
"""
from __future__ import annotations

import asyncio
from dataclasses import dataclass
from datetime import date, datetime, timezone
from typing import Any, Awaitable, Callable
from zoneinfo import ZoneInfo

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.simpress.db.models import Invoice
from app.simpress.services import paid_service, send_pipeline
from app.simpress.services.invoices_service import OPEN_STATUSES

_SP = ZoneInfo("America/Sao_Paulo")


@dataclass
class ReconfirmSummary:
    invoices: int = 0
    buttons_sent: int = 0
    aborted: bool = False


def sp_today() -> date:
    return datetime.now(timezone.utc).astimezone(_SP).date()


def is_due(invoice: Any, *, today_sp: date) -> bool:
    """Soft-pending, portal ainda aberto e o dia do recheck já chegou (D-16)."""
    signals = paid_service.signals_for(invoice)
    if not signals.user_paid_pending_recheck or paid_service.is_hard_stop(signals):
        return False
    if signals.recheck_after is None:
        return False
    return today_sp >= signals.recheck_after


def claim_key(invoice: Any, *, contact_id: int) -> tuple[int, int, int]:
    """`invoice × confirm_cycle × contato` — lê o ciclo atual, nunca incrementa."""
    return (
        int(invoice.id),
        int(getattr(invoice, "confirm_cycle", 0) or 0),
        int(contact_id),
    )


def list_due(db: Session, today_sp: date) -> list[Invoice]:
    rows = db.scalars(
        select(Invoice).where(
            Invoice.status.in_(tuple(OPEN_STATUSES)),
            Invoice.admin_settled.is_(False),
            Invoice.user_paid_pending_recheck.is_(True),
        )
    )
    return [inv for inv in rows if is_due(inv, today_sp=today_sp)]


async def process_due_async(
    db: Session,
    *,
    today_sp: date | None = None,
    zap_factory: Callable[[], Any] | None = None,
    sleep: Callable[[float], Awaitable[None]] | None = None,
) -> ReconfirmSummary:
    summary = ReconfirmSummary()
    today = today_sp or sp_today()

    due = list_due(db, today)
    summary.invoices = len(due)
    if not due:
        return summary

    factory = zap_factory or send_pipeline._default_zap_factory
    client = factory()

    if not await client.is_connected():
        summary.aborted = True
        return summary

    wa_mode = await send_pipeline._resolve_whatsapp_mode(client)
    pacer = send_pipeline.Pacer(sleep or asyncio.sleep)
    pago = send_pipeline.PagoTemplate(db, client)

    for invoice in due:
        summary.buttons_sent += await send_pipeline.send_pago_buttons(
            db,
            client,
            invoice,
            stage=send_pipeline.RECONFIRM_STAGE,
            pacer=pacer,
            wa_mode=wa_mode,
            pago=pago,
        )
    return summary


def process_due(
    db: Session,
    *,
    today_sp: date | None = None,
    zap_factory: Callable[[], Any] | None = None,
    sleep: Callable[[float], Awaitable[None]] | None = None,
) -> ReconfirmSummary:
    """Wrapper síncrono. Dentro de um loop rodando, chame ``process_due_async``.

    ponytail: sem lock próprio — o único caller em produção é o cron diário, que
    roda depois do remind. Se outro caller aparecer, compartilhar o lock do
    send_pipeline.
    """
    return asyncio.run(
        process_due_async(
            db, today_sp=today_sp, zap_factory=zap_factory, sleep=sleep
        )
    )
