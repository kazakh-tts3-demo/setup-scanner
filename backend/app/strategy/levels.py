"""Trade planning calculations for long springs and short upthrusts."""

from dataclasses import dataclass
from math import isfinite


@dataclass(frozen=True)
class TradeLevels:
    entry: float
    stop: float
    tp1: float
    tp2: float
    tp1_r: float
    tp2_r: float

    @property
    def risk(self) -> float:
        return self.entry - self.stop


def calculate_levels(
    entry: float,
    spring_low: float,
    atr: float,
    range_low: float,
    range_high: float,
    *,
    stop_atr_buffer: float = 0.25,
) -> TradeLevels:
    """Calculate signal-close levels using the initial range and spring extreme."""
    if any(not isfinite(value) or value <= 0 for value in (
        entry, spring_low, atr, range_low, range_high,
    )):
        raise ValueError("Entry, spring low, ATR, and range prices must be positive and finite")
    if not isfinite(stop_atr_buffer) or stop_atr_buffer < 0:
        raise ValueError("The ATR stop buffer must be finite and nonnegative")
    if not spring_low < range_low < range_high:
        raise ValueError("A long spring low must sit below a valid trading range")
    stop = spring_low - stop_atr_buffer * atr
    tp1 = range_high
    tp2 = range_high + (range_high - range_low)
    risk = entry - stop
    if not 0 < stop < entry or not isfinite(tp2):
        raise ValueError("Trade levels must be finite with a positive stop below entry")
    # A late confirmation can close above a target. Preserve the original
    # target so the mandatory reward-to-risk check can reject the setup.
    return TradeLevels(entry, stop, tp1, tp2, (tp1 - entry) / risk, (tp2 - entry) / risk)


def calculate_short_levels(
    entry: float,
    upthrust_high: float,
    atr: float,
    range_low: float,
    range_high: float,
    *,
    stop_atr_buffer: float = 0.25,
) -> TradeLevels:
    """Calculate signal-close levels for a short entry using the initial range and upthrust extreme."""
    if any(not isfinite(value) or value <= 0 for value in (
        entry, upthrust_high, atr, range_low, range_high,
    )):
        raise ValueError("Entry, upthrust high, ATR, and range prices must be positive and finite")
    if not isfinite(stop_atr_buffer) or stop_atr_buffer < 0:
        raise ValueError("The ATR stop buffer must be finite and nonnegative")
    if not range_low < range_high < upthrust_high:
        raise ValueError("A short upthrust high must sit above a valid trading range")
    stop = upthrust_high + stop_atr_buffer * atr
    tp1 = range_low
    tp2 = range_low - (range_high - range_low)
    risk = stop - entry
    if not 0 < entry < stop or not isfinite(tp2):
        raise ValueError("Trade levels must be finite with a positive entry below stop")
    # A late confirmation can close below a target. Preserve the original
    # target so the mandatory reward-to-risk check can reject the setup.
    return TradeLevels(entry, stop, tp1, tp2, (entry - tp1) / risk, (entry - tp2) / risk)


def calculate_position_size(
    account_size: float, risk_percent: float, entry: float, stop: float
) -> float:
    """Return units at a percentage risk budget, where 1 means one percent."""
    if any(not isfinite(value) for value in (account_size, risk_percent, entry, stop)):
        raise ValueError("Position size inputs must be finite")
    if account_size < 0 or not 0 <= risk_percent <= 100:
        raise ValueError("Use a nonnegative account size and a risk percentage between 0 and 100")
    if min(entry, stop) <= 0 or entry == stop:
        raise ValueError("Entry and stop must be distinct positive prices")
    return (account_size * (risk_percent / 100)) / abs(entry - stop)
