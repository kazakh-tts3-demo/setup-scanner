"""Causal Wyckoff upthrust detection on completed daily bars (short side)."""

from collections import deque
from collections.abc import Iterable
from dataclasses import dataclass
from math import isfinite

from .detector import DailyBar, Event, Setup, _average


@dataclass(frozen=True)
class ShortDetectorConfig:
    rule_version: str = "wyckoff-short-v1"
    advance_lookback: int = 126
    advance_fraction: float = 0.20
    atr_period: int = 14
    climax_volume_period: int = 50
    climax_range_multiple: float = 2.0
    climax_volume_multiple: float = 2.0
    reaction_window: int = 10
    resistance_tolerance_atr: float = 0.5
    range_min_bars: int = 20
    resistance_tests: int = 2
    range_max_bars: int = 180
    reclaim_window: int = 5
    volume_period: int = 20
    shallow_penetration_atr: float = 1.0
    quiet_volume_multiple: float = 1.5
    test_window: int = 30
    test_volume_fraction: float = 0.75
    weakness_volume_multiple: float = 1.2
    pullback_window: int = 8

    def __post_init__(self) -> None:
        periods = (
            self.advance_lookback, self.atr_period, self.climax_volume_period,
            self.reaction_window, self.range_min_bars, self.resistance_tests,
            self.range_max_bars, self.reclaim_window, self.volume_period,
            self.test_window, self.pullback_window,
        )
        if any(type(period) is not int or period < 1 for period in periods):
            raise ValueError("detector periods and counts must be positive integers")
        if self.range_max_bars < max(self.reaction_window, self.range_min_bars):
            raise ValueError("range maximum must cover the reaction and minimum range")
        ratios = (
            self.climax_range_multiple, self.climax_volume_multiple, self.resistance_tolerance_atr,
            self.shallow_penetration_atr, self.quiet_volume_multiple, self.weakness_volume_multiple,
        )
        if any(not isfinite(ratio) or ratio <= 0 for ratio in ratios):
            raise ValueError("detector multiples must be positive and finite")
        if not 0 < self.advance_fraction < 1 or not 0 < self.test_volume_fraction < 1:
            raise ValueError("advance and test volume fractions must be between zero and one")


@dataclass(frozen=True)
class ShortObservation:
    index: int
    bar: DailyBar
    atr: float | None
    closing_atr: float | None
    volume_average: float | None
    climax_volume_average: float | None
    previous_low: DailyBar | None


@dataclass
class ShortCandidate:
    setup: Setup
    climax: ShortObservation
    reaction: ShortObservation | None = None
    tests: int = 0
    range_formed: bool = False
    breach: ShortObservation | None = None
    extreme: ShortObservation | None = None
    reclaim: ShortObservation | None = None
    weakness: ShortObservation | None = None
    pullback_checked: bool = False


def _observe_short(bars: Iterable[DailyBar], rules: ShortDetectorConfig) -> Iterable[ShortObservation]:
    true_ranges: deque[float] = deque(maxlen=rules.atr_period)
    volumes: deque[float] = deque(maxlen=max(rules.climax_volume_period, rules.volume_period))
    lows: deque[tuple[int, DailyBar]] = deque()
    previous: DailyBar | None = None
    for index, bar in enumerate(bars):
        if previous is not None and bar.session <= previous.session:
            raise ValueError("bars must have strictly increasing sessions")
        while lows and lows[0][0] < index - rules.advance_lookback:
            lows.popleft()
        prior_atr = _average(true_ranges, rules.atr_period)
        previous_close = previous.close if previous is not None else bar.close
        true_ranges.append(max(bar.high, previous_close) - min(bar.low, previous_close))
        yield ShortObservation(
            index, bar,
            prior_atr,
            _average(true_ranges, rules.atr_period),
            _average(volumes, rules.volume_period),
            _average(volumes, rules.climax_volume_period),
            lows[0][1] if index >= rules.advance_lookback else None,
        )
        volumes.append(bar.volume)
        while lows and lows[-1][1].low > bar.low:
            lows.pop()
        lows.append((index, bar))
        previous = bar


def _add_short_event(
    setup: Setup, kind: str, occurrence: ShortObservation, confirmation: ShortObservation, price: float,
) -> None:
    setup.events.append(Event(kind, occurrence.bar.session, confirmation.bar.session, price))


def _is_buying_climax(current: ShortObservation, rules: ShortDetectorConfig) -> bool:
    bar = current.bar
    return (
        current.previous_low is not None
        and current.atr is not None
        and current.atr > 0
        and current.climax_volume_average is not None
        and current.climax_volume_average > 0
        and bar.close >= current.previous_low.low * (1 + rules.advance_fraction)
        and bar.high - bar.low >= current.atr * rules.climax_range_multiple
        and bar.volume >= current.climax_volume_average * rules.climax_volume_multiple
    )


def _start_short(symbol: str, current: ShortObservation, rules: ShortDetectorConfig) -> ShortCandidate:
    setup = Setup(
        symbol=symbol, direction="short",
        range_high=current.bar.high, rule_version=rules.rule_version,
    )
    _add_short_event(setup, "prior_advance", current, current, current.bar.close)
    _add_short_event(setup, "buying_climax", current, current, current.bar.high)
    return ShortCandidate(setup, current)


def _pivot_high(recent: deque[ShortObservation]) -> ShortObservation | None:
    if len(recent) < 3:
        return None
    left, middle, right = recent
    if middle.bar.high > left.bar.high and middle.bar.high >= right.bar.high:
        return middle
    return None


def _trigger_short(setup: Setup, current: ShortObservation) -> None:
    setup.status = "triggered"
    setup.trigger_date = current.bar.session
    setup.entry = current.bar.close
    setup.trigger_atr = current.closing_atr
    _add_short_event(setup, "trigger", current, current, current.bar.close)


def _resolve_upthrust(candidate: ShortCandidate, current: ShortObservation, rules: ShortDetectorConfig) -> None:
    setup = candidate.setup
    assert candidate.breach is not None and candidate.extreme is not None
    assert setup.range_high is not None
    extreme = candidate.extreme
    if current.bar.high > extreme.bar.high:
        extreme = candidate.extreme = current
    setup.spring_high = extreme.bar.high

    if current.bar.close < setup.range_high:
        shallow = (
            extreme.atr is not None
            and extreme.bar.high - setup.range_high < extreme.atr * rules.shallow_penetration_atr
        )
        quiet = extreme.volume_average is not None and (
            extreme.bar.volume < extreme.volume_average * rules.quiet_volume_multiple
        )
        setup.spring_type = 3 if shallow and quiet else 2
        candidate.reclaim = current
        _add_short_event(setup, "upthrust", extreme, current, extreme.bar.high)
        if setup.spring_type == 3:
            _trigger_short(setup, current)
    elif current.index - candidate.breach.index >= rules.reclaim_window:
        # A failed reclaim is a breakout regardless of its volume.
        setup.spring_type = 1
        setup.status = "invalidated"
        _add_short_event(setup, "breakout", extreme, current, extreme.bar.high)


def _confirm_upthrust_test(
    candidate: ShortCandidate, current: ShortObservation,
    pivot: ShortObservation | None, rules: ShortDetectorConfig,
) -> None:
    setup = candidate.setup
    assert candidate.reclaim is not None and candidate.extreme is not None
    assert setup.spring_high is not None
    if current.bar.close > setup.spring_high:
        setup.status = "invalidated"
        _add_short_event(setup, "invalidation", current, current, current.bar.close)
    elif current.index - candidate.reclaim.index > rules.test_window:
        setup.status = "expired"
        _add_short_event(setup, "test_expired", current, current, current.bar.close)
    elif (
        pivot is not None
        and pivot.index > candidate.reclaim.index
        and pivot.bar.high <= setup.spring_high
        and pivot.bar.volume < candidate.extreme.bar.volume * rules.test_volume_fraction
    ):
        _add_short_event(setup, "test", pivot, current, pivot.bar.high)
        _trigger_short(setup, current)


def _build_distribution_range(
    candidate: ShortCandidate, current: ShortObservation, previous: ShortObservation,
    pivot: ShortObservation | None, rules: ShortDetectorConfig,
) -> None:
    setup = candidate.setup
    assert setup.range_high is not None
    age = current.index - candidate.climax.index
    if age <= rules.reaction_window:
        if candidate.reaction is None or current.bar.low < candidate.reaction.bar.low:
            candidate.reaction = current
        if age == rules.reaction_window:
            setup.range_low = candidate.reaction.bar.low
            _add_short_event(setup, "automatic_reaction", candidate.reaction, current, setup.range_low)
        if current.bar.close > setup.range_high:
            setup.status = "invalidated"
            _add_short_event(setup, "range_invalidation", current, current, current.bar.close)
        return

    assert candidate.reaction is not None and setup.range_low is not None
    if age >= rules.range_max_bars:
        setup.status = "expired"
        _add_short_event(setup, "range_expired", current, current, current.bar.close)
        return

    if not candidate.range_formed and (
        pivot is not None
        and pivot.index > candidate.reaction.index
        and pivot.atr is not None
        and abs(pivot.bar.high - setup.range_high) <= pivot.atr * rules.resistance_tolerance_atr
        and pivot.bar.volume < candidate.climax.bar.volume
    ):
        candidate.tests += 1
        kind = "secondary_test" if candidate.tests == 1 else "resistance_test"
        _add_short_event(setup, kind, pivot, current, pivot.bar.high)

    if not candidate.range_formed and (
        age + 1 >= rules.range_min_bars and candidate.tests >= rules.resistance_tests
    ):
        candidate.range_formed = True
        _add_short_event(setup, "range_confirmed", current, current, setup.range_high)

    if candidate.range_formed and current.bar.high > setup.range_high:
        setup.range_end = previous.bar.session
        candidate.breach = candidate.extreme = current
        _resolve_upthrust(candidate, current, rules)
    elif current.bar.close < setup.range_low or (
        not candidate.range_formed and current.bar.close > setup.range_high
    ):
        setup.status = "invalidated"
        _add_short_event(setup, "range_invalidation", current, current, current.bar.close)


def _track_triggered_short(
    candidate: ShortCandidate, current: ShortObservation,
    pivot: ShortObservation | None, rules: ShortDetectorConfig,
) -> None:
    setup = candidate.setup
    assert setup.spring_high is not None and setup.range_low is not None and setup.range_high is not None
    if current.bar.close > setup.spring_high:
        setup.status = "invalidated"
        _add_short_event(setup, "invalidation", current, current, current.bar.close)
        return
    if candidate.pullback_checked:
        return
    if candidate.weakness is None:
        if current.volume_average is not None and (
            current.bar.close < setup.range_low
            and current.bar.volume > current.volume_average * rules.weakness_volume_multiple
        ):
            candidate.weakness = current
            _add_short_event(setup, "sign_of_weakness", current, current, current.bar.close)
        return

    if current.index - candidate.weakness.index > rules.pullback_window:
        candidate.pullback_checked = True
    elif (
        pivot is not None
        and pivot.index > candidate.weakness.index
        and pivot.bar.high <= setup.range_high
        and pivot.volume_average is not None
        and pivot.bar.volume < pivot.volume_average * rules.weakness_volume_multiple
    ):
        candidate.pullback_checked = True
        _add_short_event(setup, "last_point_of_supply", pivot, current, pivot.bar.high)


def scan_short(
    bars: Iterable[DailyBar], config: ShortDetectorConfig | None = None, *, symbol: str = "",
) -> list[Setup]:
    """Consume one symbol's bars in order and return its short setup history."""
    rules = config or ShortDetectorConfig()
    history: list[Setup] = []
    triggered: list[ShortCandidate] = []
    recent: deque[ShortObservation] = deque(maxlen=3)
    active: ShortCandidate | None = None
    for current in _observe_short(bars, rules):
        recent.append(current)
        pivot = _pivot_high(recent)
        for candidate in triggered:
            _track_triggered_short(candidate, current, pivot, rules)
        triggered = [candidate for candidate in triggered if candidate.setup.status == "triggered"]

        if active is None:
            if _is_buying_climax(current, rules):
                active = _start_short(symbol, current, rules)
                history.append(active.setup)
            continue
        if active.reclaim is not None:
            _confirm_upthrust_test(active, current, pivot, rules)
        elif active.breach is not None:
            _resolve_upthrust(active, current, rules)
        else:
            _build_distribution_range(active, current, recent[-2], pivot, rules)

        if active.setup.status == "triggered":
            triggered.append(active)
        if active.setup.status != "forming":
            active = None
    return history
