"""Derive one-shot daily-close alerts from confirmed detector events."""

from dataclasses import dataclass
from datetime import date
from hashlib import sha256
import json

from backend.app.scanner import Setup
from backend.app.strategy import TradeLevels


@dataclass(frozen=True)
class AlertEvent:
    setup_id: str
    event_id: str
    session: date
    kind: str


def derive_alert_events(setup: Setup, levels: TradeLevels, bars) -> list[AlertEvent]:
    """Use closes for alert events and keep simulated intraday fills separate."""
    triggered = setup.trigger_date
    if triggered is None:
        return []
    climax = next(event for event in setup.events if event.kind == "selling_climax")
    identity = json.dumps([
        setup.symbol, setup.direction, setup.rule_version, climax.date.isoformat(),
        triggered.isoformat(),
    ], separators=(",", ":"))
    setup_id = sha256(identity.encode()).hexdigest()
    events = []

    def emit(kind, session):
        events.append(AlertEvent(setup_id, f"{setup_id}:{kind}", session, kind))

    emit("new_setup", triggered)
    emit("entry_triggered", triggered)
    invalidation = next(
        (event.confirmed_date for event in setup.events if event.kind == "invalidation"), None
    )
    first_target_reached = False
    for bar in bars:
        if bar.session <= triggered:
            continue
        if invalidation is not None and bar.session > invalidation:
            break
        if bar.close <= levels.stop:
            emit("stop_reached", bar.session)
            break
        if bar.close >= levels.tp1 and not first_target_reached:
            emit("tp1_reached", bar.session)
            first_target_reached = True
        if bar.close >= levels.tp2:
            emit("tp2_reached", bar.session)
            break
    if invalidation is not None:
        emit("setup_invalidated", invalidation)
    return events
