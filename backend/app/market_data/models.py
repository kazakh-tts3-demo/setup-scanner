from dataclasses import dataclass
from datetime import date, datetime
from math import isfinite


@dataclass(frozen=True)
class Bar:
    """A closed session. Equity dates are exchange-local, crypto dates are UTC."""

    session: date
    open: float
    high: float
    low: float
    close: float
    volume: float

    def __post_init__(self) -> None:
        if not isinstance(self.session, date) or isinstance(self.session, datetime):
            raise ValueError("session must be a date")
        prices = self.open, self.high, self.low, self.close
        if any(not isfinite(price) or price <= 0 for price in prices):
            raise ValueError("prices must be finite and positive")
        if self.low > min(self.open, self.close) or self.high < max(self.open, self.close):
            raise ValueError("open and close must lie between low and high")
        if not isfinite(self.volume) or self.volume < 0:
            raise ValueError("volume must be finite and nonnegative")


@dataclass(frozen=True)
class Dataset:
    provider: str
    rights: str = "development"


def normalize_symbol(value: str) -> str:
    symbol = value.strip().upper()
    if not symbol or any(char.isspace() for char in symbol):
        raise ValueError("invalid symbol")
    return symbol


def ordered_bars(bars: list[Bar]) -> list[Bar]:
    sessions: dict[date, Bar] = {}
    for bar in bars:
        if bar.session in sessions and bar != sessions[bar.session]:
            raise ValueError(f"conflicting bars on {bar.session}")
        sessions[bar.session] = bar
    return sorted(sessions.values(), key=lambda bar: bar.session)
