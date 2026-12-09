"""Causal Wyckoff spring detection on completed daily bars."""

from collections import deque
from collections.abc import Iterable
from dataclasses import dataclass, field
from datetime import date
from itertools import islice
from math import isfinite
from typing import Literal, Protocol


class DailyBar(Protocol):
    session: date
    open: float
    high: float
    low: float
    close: float
    volume: float


@dataclass(frozen=True)
class DetectorConfig:
    rule_version: str = "wyckoff-long-v1"
    decline_lookback: int = 126
    decline_fraction: float = 0.20
    atr_period: int = 14
    climax_volume_period: int = 50
    climax_range_multiple: float = 2.0
    climax_volume_multiple: float = 2.0
    rally_window: int = 10
    support_tolerance_atr: float = 0.5
    range_min_bars: int = 20
    support_tests: int = 2
    range_max_bars: int = 180
    reclaim_window: int = 5
    volume_period: int = 20
    shallow_penetration_atr: float = 1.0
    quiet_volume_multiple: float = 1.5
    test_window: int = 30
    test_volume_fraction: float = 0.75
    strength_volume_multiple: float = 1.2
    pullback_window: int = 8

    def __post_init__(self) -> None:
        periods = (
            self.decline_lookback, self.atr_period, self.climax_volume_period,
            self.rally_window, self.range_min_bars, self.support_tests,
            self.range_max_bars, self.reclaim_window, self.volume_period,
            self.test_window, self.pullback_window,
        )
        if any(type(period) is not int or period < 1 for period in periods):
            raise ValueError("detector periods and counts must be positive integers")
        if self.range_max_bars < max(self.rally_window, self.range_min_bars):
            raise ValueError("range maximum must cover the rally and minimum range")
        ratios = (
            self.climax_range_multiple, self.climax_volume_multiple, self.support_tolerance_atr,
            self.shallow_penetration_atr, self.quiet_volume_multiple, self.strength_volume_multiple,
        )
        if any(not isfinite(ratio) or ratio <= 0 for ratio in ratios):
            raise ValueError("detector multiples must be positive and finite")
        if not 0 < self.decline_fraction < 1 or not 0 < self.test_volume_fraction < 1:
            raise ValueError("decline and test volume fractions must be between zero and one")


@dataclass(frozen=True)
class Event:
    kind: str
    date: date
    confirmed_date: date
    price: float


@dataclass
class Setup:
    symbol: str
    direction: Literal["long"] = "long"
    status: Literal["forming", "triggered", "invalidated", "expired"] = "forming"
    events: list[Event] = field(default_factory=list)
    range_low: float | None = None
    range_high: float | None = None
    range_end: date | None = None
    spring_type: int | None = None
    spring_low: float | None = None
    spring_high: float | None = None
    trigger_date: date | None = None
    entry: float | None = None
    trigger_atr: float | None = None
    rule_version: str = ""


@dataclass(frozen=True)
class Observation:
    index: int
    bar: DailyBar
    atr: float | None
    closing_atr: float | None
    volume_average: float | None
    climax_volume_average: float | None
    previous_high: DailyBar | None


@dataclass
class Candidate:
    setup: Setup
    climax: Observation
    rally: Observation | None = None
    tests: int = 0
    range_formed: bool = False
    breach: Observation | None = None
    extreme: Observation | None = None
    reclaim: Observation | None = None
    strength: Observation | None = None
    pullback_checked: bool = False


def _average(window: deque[float], period: int) -> float | None:
    if len(window) < period:
        return None
    return sum(islice(window, len(window) - period, None)) / period


def _observe(bars: Iterable[DailyBar], rules: DetectorConfig) -> Iterable[Observation]:
    true_ranges: deque[float] = deque(maxlen=rules.atr_period)
    volumes: deque[float] = deque(maxlen=max(rules.climax_volume_period, rules.volume_period))
    highs: deque[tuple[int, DailyBar]] = deque()
    previous: DailyBar | None = None
    for index, bar in enumerate(bars):
        if previous is not None and bar.session <= previous.session:
            raise ValueError("bars must have strictly increasing sessions")
        while highs and highs[0][0] < index - rules.decline_lookback:
            highs.popleft()
        prior_atr = _average(true_ranges, rules.atr_period)
        previous_close = previous.close if previous is not None else bar.close
        true_ranges.append(max(bar.high, previous_close) - min(bar.low, previous_close))
        yield Observation(
            index, bar,
            prior_atr,
            _average(true_ranges, rules.atr_period),
            _average(volumes, rules.volume_period),
            _average(volumes, rules.climax_volume_period),
            highs[0][1] if index >= rules.decline_lookback else None,
        )
        volumes.append(bar.volume)
        while highs and highs[-1][1].high < bar.high:
            highs.pop()
        highs.append((index, bar))
        previous = bar


def _add_event(
    setup: Setup, kind: str, occurrence: Observation, confirmation: Observation, price: float,
) -> None:
    setup.events.append(Event(kind, occurrence.bar.session, confirmation.bar.session, price))


def _is_climax(current: Observation, rules: DetectorConfig) -> bool:
    bar = current.bar
    return (
        current.previous_high is not None
        and current.atr is not None
        and current.atr > 0
        and current.climax_volume_average is not None
        and current.climax_volume_average > 0
        and bar.close <= current.previous_high.high * (1 - rules.decline_fraction)
        and bar.high - bar.low >= current.atr * rules.climax_range_multiple
        and bar.volume >= current.climax_volume_average * rules.climax_volume_multiple
    )


def _start(symbol: str, current: Observation, rules: DetectorConfig) -> Candidate:
    setup = Setup(symbol=symbol, range_low=current.bar.low, rule_version=rules.rule_version)
    _add_event(setup, "prior_decline", current, current, current.bar.close)
    _add_event(setup, "selling_climax", current, current, current.bar.low)
    return Candidate(setup, current)


def _pivot_low(recent: deque[Observation]) -> Observation | None:
    if len(recent) < 3:
        return None
    left, middle, right = recent
    if middle.bar.low < left.bar.low and middle.bar.low <= right.bar.low:
        return middle
    return None


def _trigger(setup: Setup, current: Observation) -> None:
    setup.status = "triggered"
    setup.trigger_date = current.bar.session
    setup.entry = current.bar.close
    setup.trigger_atr = current.closing_atr
    _add_event(setup, "trigger", current, current, current.bar.close)


def _resolve_breach(candidate: Candidate, current: Observation, rules: DetectorConfig) -> None:
    setup = candidate.setup
    assert candidate.breach is not None and candidate.extreme is not None
    assert setup.range_low is not None
    extreme = candidate.extreme
    if current.bar.low < extreme.bar.low:
        extreme = candidate.extreme = current
    setup.spring_low = extreme.bar.low

    if current.bar.close > setup.range_low:
        shallow = (
            extreme.atr is not None
            and setup.range_low - extreme.bar.low < extreme.atr * rules.shallow_penetration_atr
        )
        quiet = extreme.volume_average is not None and (
            extreme.bar.volume < extreme.volume_average * rules.quiet_volume_multiple
        )
        setup.spring_type = 3 if shallow and quiet else 2
        candidate.reclaim = current
        _add_event(setup, "spring", extreme, current, extreme.bar.low)
        if setup.spring_type == 3:
            _trigger(setup, current)
    elif current.index - candidate.breach.index >= rules.reclaim_window:
        # A failed reclaim is a breakdown regardless of its volume.
        setup.spring_type = 1
        setup.status = "invalidated"
        _add_event(setup, "breakdown", extreme, current, extreme.bar.low)


def _confirm_test(
    candidate: Candidate, current: Observation, pivot: Observation | None, rules: DetectorConfig,
) -> None:
    setup = candidate.setup
    assert candidate.reclaim is not None and candidate.extreme is not None
    assert setup.spring_low is not None
    if current.bar.close < setup.spring_low:
        setup.status = "invalidated"
        _add_event(setup, "invalidation", current, current, current.bar.close)
    elif current.index - candidate.reclaim.index > rules.test_window:
        setup.status = "expired"
        _add_event(setup, "test_expired", current, current, current.bar.close)
    elif (
        pivot is not None
        and pivot.index > candidate.reclaim.index
        and pivot.bar.low >= setup.spring_low
        and pivot.bar.volume < candidate.extreme.bar.volume * rules.test_volume_fraction
    ):
        _add_event(setup, "test", pivot, current, pivot.bar.low)
        _trigger(setup, current)


def _build_range(
    candidate: Candidate, current: Observation, previous: Observation,
    pivot: Observation | None, rules: DetectorConfig,
) -> None:
    setup = candidate.setup
    assert setup.range_low is not None
    age = current.index - candidate.climax.index
    if age <= rules.rally_window:
        if candidate.rally is None or current.bar.high > candidate.rally.bar.high:
            candidate.rally = current
        if age == rules.rally_window:
            setup.range_high = candidate.rally.bar.high
            _add_event(setup, "automatic_rally", candidate.rally, current, setup.range_high)
        if current.bar.close < setup.range_low:
            setup.status = "invalidated"
            _add_event(setup, "range_invalidation", current, current, current.bar.close)
        return

    assert candidate.rally is not None and setup.range_high is not None
    if age >= rules.range_max_bars:
        setup.status = "expired"
        _add_event(setup, "range_expired", current, current, current.bar.close)
        return

    if not candidate.range_formed and (
        pivot is not None
        and pivot.index > candidate.rally.index
        and pivot.atr is not None
        and abs(pivot.bar.low - setup.range_low) <= pivot.atr * rules.support_tolerance_atr
        and pivot.bar.volume < candidate.climax.bar.volume
    ):
        candidate.tests += 1
        kind = "secondary_test" if candidate.tests == 1 else "support_test"
        _add_event(setup, kind, pivot, current, pivot.bar.low)

    if not candidate.range_formed and (
        age + 1 >= rules.range_min_bars and candidate.tests >= rules.support_tests
    ):
        candidate.range_formed = True
        _add_event(setup, "range_confirmed", current, current, setup.range_low)

    if candidate.range_formed and current.bar.low < setup.range_low:
        setup.range_end = previous.bar.session
        candidate.breach = candidate.extreme = current
        _resolve_breach(candidate, current, rules)
    elif current.bar.close > setup.range_high or (
        not candidate.range_formed and current.bar.close < setup.range_low
    ):
        setup.status = "invalidated"
        _add_event(setup, "range_invalidation", current, current, current.bar.close)


def _track_triggered(
    candidate: Candidate, current: Observation, pivot: Observation | None, rules: DetectorConfig,
) -> None:
    setup = candidate.setup
    assert setup.spring_low is not None and setup.range_high is not None and setup.range_low is not None
    if current.bar.close < setup.spring_low:
        setup.status = "invalidated"
        _add_event(setup, "invalidation", current, current, current.bar.close)
        return
    if candidate.pullback_checked:
        return
    if candidate.strength is None:
        if current.volume_average is not None and (
            current.bar.close > setup.range_high
            and current.bar.volume > current.volume_average * rules.strength_volume_multiple
        ):
            candidate.strength = current
            _add_event(setup, "sign_of_strength", current, current, current.bar.close)
        return

    if current.index - candidate.strength.index > rules.pullback_window:
        candidate.pullback_checked = True
    elif (
        pivot is not None
        and pivot.index > candidate.strength.index
        and pivot.bar.low >= setup.range_low
        and pivot.volume_average is not None
        and pivot.bar.volume < pivot.volume_average * rules.strength_volume_multiple
    ):
        candidate.pullback_checked = True
        _add_event(setup, "last_point_of_support", pivot, current, pivot.bar.low)


def scan(
    bars: Iterable[DailyBar], config: DetectorConfig | None = None, *, symbol: str = "",
) -> list[Setup]:
    """Consume one symbol's bars in order and return its setup history."""
    rules = config or DetectorConfig()
    history: list[Setup] = []
    triggered: list[Candidate] = []
    recent: deque[Observation] = deque(maxlen=3)
    active: Candidate | None = None
    for current in _observe(bars, rules):
        recent.append(current)
        pivot = _pivot_low(recent)
        for candidate in triggered:
            _track_triggered(candidate, current, pivot, rules)
        triggered = [candidate for candidate in triggered if candidate.setup.status == "triggered"]

        if active is None:
            if _is_climax(current, rules):
                active = _start(symbol, current, rules)
                history.append(active.setup)
            continue
        if active.reclaim is not None:
            _confirm_test(active, current, pivot, rules)
        elif active.breach is not None:
            _resolve_breach(active, current, rules)
        else:
            _build_range(active, current, recent[-2], pivot, rules)

        if active.setup.status == "triggered":
            triggered.append(active)
        if active.setup.status != "forming":
            active = None
    return history
