"""Simulate long trades after the detector has published an entry signal."""

from dataclasses import dataclass
from datetime import date
from math import isfinite

from backend.app.market_data import Bar


@dataclass(frozen=True)
class ExecutionConfig:
    fee_bps: float = 0
    slippage_bps: float = 0

    def __post_init__(self):
        for value in (self.fee_bps, self.slippage_bps):
            if not isfinite(value) or not 0 <= value < 10_000:
                raise ValueError("Fees and slippage must be in [0, 10000) bps")


@dataclass(frozen=True)
class TradeOutcome:
    outcome: str
    entry_date: date | None = None
    entry_fill: float | None = None
    exit_date: date | None = None
    exit_fill: float | None = None
    net_r: float | None = None


def simulate_trade(
    future_bars: list[Bar],
    stop: float,
    target: float,
    config: ExecutionConfig,
) -> TradeOutcome:
    """Enter next open and track TP1 versus stop, resolving same-bar ties to stop."""
    if not future_bars:
        return TradeOutcome("awaiting_entry")

    first = future_bars[0]
    slippage = config.slippage_bps / 10_000
    fees = config.fee_bps / 10_000
    entry = first.open * (1 + slippage)
    if first.open <= stop or entry >= target:
        return TradeOutcome("skipped_open_outside_levels")

    for bar in future_bars:
        if bar.open <= stop:
            outcome, exit_price = "stop", bar.open
        elif bar.open >= target:
            outcome, exit_price = "tp1", bar.open
        elif bar.low <= stop:
            outcome, exit_price = "stop", stop
        elif bar.high >= target:
            outcome, exit_price = "tp1", target
        else:
            continue

        exit_fill = exit_price * (1 - slippage)
        pnl = exit_fill - entry - fees * (entry + exit_fill)
        return TradeOutcome(
            outcome,
            first.session,
            entry,
            bar.session,
            exit_fill,
            pnl / (entry - stop),
        )

    return TradeOutcome("open", first.session, entry)
