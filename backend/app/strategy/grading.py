"""Evaluate the shared checklist with explicit point-in-time context."""

from __future__ import annotations

from collections.abc import Sequence
from dataclasses import dataclass
from datetime import date
from math import isfinite
from statistics import mean
from typing import TYPE_CHECKING

if TYPE_CHECKING:
    from backend.app.market_data import Bar


@dataclass(frozen=True)
class GradeContext:
    market_trend: bool | None = None
    sector_strength: bool | None = None
    relative_strength: bool | None = None
    volume_behavior: bool | None = None
    event_risk: bool | None = None


@dataclass(frozen=True)
class GradeInputs(GradeContext):
    structure: bool | None = None
    spring_quality: bool | None = None
    reward_to_risk: float | None = None


@dataclass(frozen=True)
class GradeCheck:
    name: str
    passed: bool | None
    mandatory: bool = False
    value: float | None = None


@dataclass(frozen=True)
class GradeResult:
    grade: str | None
    checks: tuple[GradeCheck, ...]
    alert_eligible: bool


def grade_setup(
    inputs: GradeInputs,
    *,
    context: GradeContext | None = None,
    minimum_reward_to_risk: float = 3.0,
) -> GradeResult:
    if not isfinite(minimum_reward_to_risk) or minimum_reward_to_risk <= 0:
        raise ValueError("Minimum reward to risk must be positive and finite")
    reward_to_risk = inputs.reward_to_risk
    if reward_to_risk is not None and not isfinite(reward_to_risk):
        raise ValueError("Reward to risk must be finite")

    def context_value(name: str) -> bool | None:
        explicit = getattr(inputs, name)
        if explicit is not None or context is None:
            return explicit
        return getattr(context, name)

    checks = (
        GradeCheck("market_trend", context_value("market_trend")),
        GradeCheck("sector_strength", context_value("sector_strength")),
        GradeCheck("relative_strength", context_value("relative_strength")),
        GradeCheck("structure", inputs.structure, mandatory=True),
        GradeCheck("volume_behavior", context_value("volume_behavior")),
        GradeCheck("spring_quality", inputs.spring_quality, mandatory=True),
        GradeCheck(
            "reward_to_risk",
            None if reward_to_risk is None else reward_to_risk >= minimum_reward_to_risk,
            mandatory=True,
            value=reward_to_risk,
        ),
        GradeCheck("event_risk", context_value("event_risk")),
    )
    misses = sum(check.passed is False for check in checks)
    if (
        misses > 2
        or any(check.mandatory and check.passed is False for check in checks)
        or any(check.passed is None for check in checks)
    ):
        return GradeResult(None, checks, False)
    return GradeResult(("A+", "A", "B")[misses], checks, True)


def evaluate_context(
    as_of: date,
    range_start: date,
    instrument: Sequence[Bar],
    *,
    benchmark: Sequence[Bar] = (),
    sector: Sequence[Bar] = (),
    upcoming_sessions: Sequence[date] = (),
    earnings_dates: Sequence[date] | None = None,
    earnings_applicable: bool = True,
    range_end: date | None = None,
) -> GradeContext:
    """Use only bars available by the setup date to evaluate checklist context.

    Pass an earnings schedule that was already known as of the signal date.
    None means the historical schedule is unavailable. An empty schedule means
    coverage was available and no earnings were listed.
    """
    structure_end = as_of if range_end is None else range_end
    if not range_start <= structure_end <= as_of:
        raise ValueError("The range must end between its start and the signal date")
    benchmark_closes = {bar.session: bar.close for bar in benchmark if bar.session <= as_of}
    sector_closes = {bar.session: bar.close for bar in sector if bar.session <= as_of}
    range_bars = sorted(
        (bar for bar in instrument if range_start <= bar.session <= structure_end),
        key=lambda bar: bar.session,
    )
    benchmark_days = sorted(benchmark_closes)
    market_trend = None
    if as_of in benchmark_closes and len(benchmark_days) >= 50:
        latest_50 = (benchmark_closes[session] for session in benchmark_days[-50:])
        market_trend = benchmark_closes[as_of] > mean(latest_50)

    # Use 63 benchmark sessions as the fixed approximation for three months.
    sector_strength = None
    if as_of in sector_closes and as_of in benchmark_closes and len(benchmark_days) >= 64:
        start = benchmark_days[-64]
        if start in sector_closes:
            sector_strength = (
                sector_closes[as_of] / sector_closes[start]
                > benchmark_closes[as_of] / benchmark_closes[start]
            )

    paired_bars = [bar for bar in range_bars if bar.session in benchmark_closes]
    relative_strength = None
    if (
        len(paired_bars) >= 2
        and paired_bars[0].session == range_start
        and paired_bars[-1].session == structure_end
    ):
        first, last = paired_bars[0], paired_bars[-1]
        relative_strength = (
            last.close / benchmark_closes[last.session]
            > first.close / benchmark_closes[first.session]
        )

    rallies: list[float] = []
    reactions: list[float] = []
    for previous, current in zip(range_bars, range_bars[1:]):
        if current.close > previous.close:
            rallies.append(current.volume)
        elif current.close < previous.close:
            reactions.append(current.volume)
    volume_behavior = mean(rallies) > mean(reactions) if rallies and reactions else None

    event_risk = True if not earnings_applicable else None
    next_sessions = sorted({session for session in upcoming_sessions if session > as_of})[:5]
    if earnings_applicable and earnings_dates is not None:
        known_event = as_of in earnings_dates or bool(set(next_sessions).intersection(earnings_dates))
        if known_event:
            event_risk = False
        elif len(next_sessions) == 5:
            event_risk = True

    return GradeContext(market_trend, sector_strength, relative_strength, volume_behavior, event_risk)
