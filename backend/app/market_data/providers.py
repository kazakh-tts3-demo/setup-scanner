import json
import time
from collections.abc import Mapping, Sequence
from datetime import date, datetime, time as clock_time, timedelta, timezone
from typing import Protocol
from urllib.error import HTTPError, URLError
from urllib.parse import quote, urlencode, urlsplit
from urllib.request import Request, urlopen
from zoneinfo import ZoneInfo

from .models import Bar, Dataset, normalize_symbol, ordered_bars

UTC = timezone.utc
NEW_YORK = ZoneInfo("America/New_York")
DAY_MS = 86_400_000
MASSIVE_HOST = "https://api.massive.com"


class SpotExchange(Protocol):
    id: str

    def load_markets(self) -> Mapping[str, Mapping]: ...

    def fetch_ohlcv(
        self, symbol: str, timeframe: str, since: int, limit: int
    ) -> Sequence[Sequence]: ...


class MassiveDaily:
    dataset = Dataset("massive")

    def __init__(
        self, api_key: str, *, min_request_interval: float = 12.0, timeout: float = 20.0
    ) -> None:
        if not api_key.strip():
            raise ValueError("a Massive API key is required")
        if min_request_interval < 0 or timeout <= 0:
            raise ValueError("invalid Massive rate limit or timeout")
        self._api_key = api_key
        self._min_request_interval = min_request_interval
        self._timeout = timeout
        self._last_request: float | None = None

    def _get(self, url: str) -> dict:
        parts = urlsplit(url)
        if (parts.scheme, parts.netloc) != ("https", "api.massive.com"):
            raise RuntimeError("Massive returned a pagination URL outside api.massive.com")
        request = Request(url)
        request.add_unredirected_header("Authorization", f"Bearer {self._api_key}")
        for attempt in range(3):
            if self._last_request is not None:
                wait = self._min_request_interval - (time.monotonic() - self._last_request)
                if wait > 0:
                    time.sleep(wait)
            self._last_request = time.monotonic()
            retry_after = 0
            try:
                with urlopen(request, timeout=self._timeout) as response:
                    payload = json.load(response)
                break
            except HTTPError as error:
                if error.code not in {429, 500, 502, 503, 504} or attempt == 2:
                    raise RuntimeError(f"Massive request failed with HTTP {error.code}") from None
                header = error.headers.get("Retry-After", "")
                if header.isdecimal():
                    retry_after = int(header)
            except (URLError, TimeoutError):
                if attempt == 2:
                    raise RuntimeError("Massive was unreachable after three attempts") from None
            time.sleep(max(2**attempt, retry_after))
        if not isinstance(payload, dict) or payload.get("status") not in {"OK", "DELAYED"}:
            raise RuntimeError("Massive returned an unsuccessful response")
        if payload.get("adjusted") is not True:
            raise RuntimeError("Massive response did not confirm split adjustment")
        return payload

    @staticmethod
    def _bar(session: date, row: Mapping) -> Bar:
        return Bar(session, *(float(row[field]) for field in ("o", "h", "l", "c", "v")))

    @staticmethod
    def _assert_closed(session: date, now: datetime | None) -> None:
        current = _current_time(now)
        if session >= current.astimezone(NEW_YORK).date():
            raise ValueError("equity data is requested after midnight US Eastern")

    def fetch_session(self, session: date, *, now: datetime | None = None) -> dict[str, Bar]:
        """Fetch a whole completed US session. The provider can include other exchanges."""
        self._assert_closed(session, now)
        path = f"/v2/aggs/grouped/locale/us/market/stocks/{session.isoformat()}"
        query = urlencode({"adjusted": "true", "include_otc": "false"})
        payload = self._get(f"{MASSIVE_HOST}{path}?{query}")
        bars: dict[str, Bar] = {}
        for row in payload.get("results", []):
            if row.get("otc"):
                continue
            symbol = normalize_symbol(row["T"])
            bar = self._bar(session, row)
            if symbol in bars and bar != bars[symbol]:
                raise ValueError(f"Massive returned conflicting bars for {symbol} on {session}")
            bars[symbol] = bar
        return dict(sorted(bars.items()))

    def fetch_history(
        self, symbol: str, start: date, end: date, *, now: datetime | None = None
    ) -> list[Bar]:
        """Backfill one equity over an inclusive range of exchange-local dates."""
        if start > end:
            raise ValueError("start must be on or before end")
        self._assert_closed(end, now)
        ticker = quote(normalize_symbol(symbol), safe="")
        path = f"/v2/aggs/ticker/{ticker}/range/1/day/{start.isoformat()}/{end.isoformat()}"
        query = urlencode({"adjusted": "true", "sort": "asc", "limit": 50000})
        next_url = f"{MASSIVE_HOST}{path}?{query}"
        seen_urls = set()
        bars = []
        while next_url:
            if next_url in seen_urls:
                raise RuntimeError("Massive repeated a pagination URL")
            seen_urls.add(next_url)
            payload = self._get(next_url)
            for row in payload.get("results", []):
                session = datetime.fromtimestamp(row["t"] / 1000, NEW_YORK).date()
                if start <= session <= end:
                    bars.append(self._bar(session, row))
            next_url = payload.get("next_url")
        return ordered_bars(bars)


class CCXTDaily:
    def __init__(self, exchange: SpotExchange) -> None:
        self.exchange = exchange
        self.dataset = Dataset(f"ccxt:{exchange.id}")

    @classmethod
    def from_exchange_id(cls, exchange_id: str) -> "CCXTDaily":
        try:
            import ccxt
        except ImportError:
            raise RuntimeError("Install ccxt to fetch crypto bars") from None
        if exchange_id not in ccxt.exchanges:
            raise ValueError(f"unknown CCXT exchange: {exchange_id}")
        exchange_class = getattr(ccxt, exchange_id)
        return cls(exchange_class({"enableRateLimit": True}))

    def fetch_history(
        self, symbol: str, start: date, end: date, *,
        now: datetime | None = None, page_size: int = 100
    ) -> list[Bar]:
        """Fetch closed UTC daily candles from a fixed spot venue."""
        if start > end or page_size < 1:
            raise ValueError("invalid date range or page size")
        current_day = _current_time(now).date()
        last_session = min(end, current_day - timedelta(days=1))
        if start > last_session:
            return []
        if not self.exchange.load_markets().get(symbol, {}).get("spot"):
            raise ValueError(f"{symbol} is not a spot pair on {self.exchange.id}")
        cursor = _midnight_ms(start)
        until = _midnight_ms(last_session) + DAY_MS
        bars = []
        while cursor < until:
            rows = self.exchange.fetch_ohlcv(symbol, "1d", cursor, page_size)
            if not rows:
                break
            next_cursor = cursor
            for timestamp, *values in rows:
                if timestamp % DAY_MS:
                    raise ValueError("exchange returned a daily candle outside UTC midnight")
                if cursor <= timestamp < until:
                    session = datetime.fromtimestamp(timestamp / 1000, UTC).date()
                    bars.append(Bar(session, *(float(value) for value in values[:5])))
                next_cursor = max(next_cursor, timestamp + DAY_MS)
            if next_cursor == cursor:
                raise RuntimeError("CCXT returned a page that did not advance the date range")
            cursor = next_cursor
        return ordered_bars(bars)


def _current_time(now: datetime | None) -> datetime:
    current = now if now is not None else datetime.now(UTC)
    if current.utcoffset() is None:
        raise ValueError("now must include a timezone")
    return current.astimezone(UTC)


def _midnight_ms(session: date) -> int:
    return int(datetime.combine(session, clock_time(), UTC).timestamp() * 1000)
