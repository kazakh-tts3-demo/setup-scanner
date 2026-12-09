"""Evaluate a scanner signal against context known on its trigger date."""

from datetime import date

from .grading import GradeInputs, evaluate_context, grade_setup
from .levels import calculate_levels


def evaluate_signal(setup, bars, series, settings):
    swing = next(event for event in setup.events if event.kind == "selling_climax")
    context = evaluate_context(
        setup.trigger_date,
        swing.date,
        bars,
        benchmark=series.get(settings.get("benchmark", "SPY"), ()),
        sector=series.get(settings.get("sector"), ()),
        earnings_applicable=settings.get("earnings_applicable", True),
        upcoming_sessions=tuple(
            date.fromisoformat(session) for session in settings.get("sessions", ())
        ),
        earnings_dates=earnings_as_of(settings, setup.trigger_date),
        range_end=setup.range_end,
    )
    levels = calculate_levels(
        setup.entry, setup.spring_low, setup.trigger_atr, setup.range_low, setup.range_high,
    )
    events = {event.kind for event in setup.events}
    grade = grade_setup(
        GradeInputs(
            structure={"selling_climax", "automatic_rally", "secondary_test", "range_confirmed"} <= events,
            spring_quality=setup.spring_type == 3 or (
                setup.spring_type == 2 and "test" in events
            ),
            reward_to_risk=levels.tp1_r,
        ),
        context=context,
    )
    return levels, grade


def earnings_as_of(settings, session):
    snapshots = settings.get("earnings_snapshots", {})
    available = [key for key in snapshots if date.fromisoformat(key) <= session]
    if not available:
        return None
    return tuple(date.fromisoformat(event) for event in snapshots[max(available)])
