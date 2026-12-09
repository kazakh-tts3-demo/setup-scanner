from collections.abc import Mapping, Sequence
from datetime import date
from statistics import fmean

from .models import Bar


def eligible_equities(
    series: Mapping[str, Sequence[Bar]],
    session: date,
    *,
    min_price: float = 5.0,
    min_dollar_volume: float = 5_000_000.0,
    lookback: int = 20,
) -> list[str]:
    """Apply the price and volume rules to a prefiltered listing universe."""
    if lookback < 1:
        raise ValueError("lookback must be positive")
    eligible = []
    for symbol, bars in series.items():
        window = [bar for bar in bars if bar.session <= session][-lookback:]
        if len(window) < lookback or window[-1].session != session:
            continue
        if window[-1].close > min_price and fmean(
            bar.close * bar.volume for bar in window
        ) > min_dollar_volume:
            eligible.append(symbol)
    return sorted(eligible)


def top_spot_pairs(
    quote_volumes: Mapping[str, float], *, limit: int = 100
) -> list[str]:
    """Rank pairs whose daily quote volumes have been converted to a common currency."""
    if limit < 0:
        raise ValueError("limit must be nonnegative")
    return sorted(quote_volumes, key=lambda symbol: (-quote_volumes[symbol], symbol))[:limit]
