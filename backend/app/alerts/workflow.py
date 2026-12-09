"""Build one session of subscriber deliveries from a closed-bar archive."""

from datetime import date
from urllib.parse import quote, urlsplit

from backend.app.market_data import eligible_equities
from backend.app.scanner import scan
from backend.app.strategy.signal import evaluate_signal

from .events import derive_alert_events
from .telegram import AlertMessage, format_alert

GRADE_RANK = {"B": 0, "A": 1, "A+": 2}


def prepare_alerts(
    series, session: date, config, *, reference, subscribers, chart_url,
    equities=False, require_display=False,
):
    parsed_url = urlsplit(chart_url)
    if parsed_url.scheme != "https" or not parsed_url.hostname or "{symbol}" not in chart_url:
        raise ValueError("Chart URL must use HTTPS and contain {symbol}")
    if not isinstance(reference, dict) or any(not isinstance(entry, dict) for entry in reference.values()):
        raise ValueError("Reference data must be an object keyed by symbol")
    if not isinstance(subscribers, list):
        raise ValueError("Subscriptions must be a list")
    subscriptions = {}
    for subscriber in subscribers:
        if not isinstance(subscriber, dict):
            raise ValueError("Each subscription must be an object")
        grade = subscriber.get("minimum_grade")
        chat = str(subscriber.get("chat_id"))
        if grade not in GRADE_RANK or not chat.lstrip("-").isdigit() or chat in subscriptions:
            raise ValueError("Each subscription needs a unique numeric chat ID and grade B, A, or A+")
        subscriptions[chat] = GRADE_RANK[grade]

    deliveries = []
    for symbol, bars in sorted(series.items()):
        settings = reference.get(symbol, {})
        if settings.get("reference_only"):
            continue
        available = [bar for bar in bars if bar.session <= session]
        if not available or available[-1].session != session:
            continue
        for setup in scan(available, config, symbol=symbol):
            if setup.trigger_date is None:
                continue
            if equities and not eligible_equities({symbol: available}, setup.trigger_date):
                continue
            try:
                levels, grade = evaluate_signal(setup, available, series, settings)
            except ValueError:
                continue
            if not grade.alert_eligible:
                continue
            recipients = [chat for chat, minimum in subscriptions.items() if GRADE_RANK[grade.grade] >= minimum]
            if not recipients:
                continue
            for event in derive_alert_events(setup, levels, available):
                if event.session != session:
                    continue
                if require_display:
                    _require_display(reference, symbol, settings)
                message = format_alert(AlertMessage(
                    event.kind,
                    symbol,
                    setup.direction,
                    grade.grade,
                    levels,
                    chart_url.replace("{symbol}", quote(symbol, safe="")).replace(
                        "{setup_id}", event.setup_id,
                    ),
                ))
                if len(message) > 4096:
                    raise ValueError("Alert text exceeds Telegram's 4096 character limit")
                deliveries.extend(
                    (event.event_id, chat, message)
                    for chat in recipients
                )
    return deliveries


def _require_display(reference, symbol, settings):
    sources = {symbol, settings.get("benchmark", "SPY"), settings.get("sector")}
    for source in sorted(sources - {None}):
        if reference.get(source, {}).get("data_rights") != "display":
            raise ValueError(f"Telegram delivery requires display rights for {source}")
