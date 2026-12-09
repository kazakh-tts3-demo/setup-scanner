import json
import unittest
from datetime import date, datetime, timedelta, timezone
from io import BytesIO
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import Mock, patch
from urllib.error import HTTPError

from backend.app.market_data import (
    Bar,
    CCXTDaily,
    MassiveDaily,
    eligible_equities,
    read_csv,
    top_spot_pairs,
    write_csv,
)

DAY = date(2025, 1, 2)
NOW = datetime(2025, 1, 4, tzinfo=timezone.utc)


def bar(day=DAY, *, volume=1_000_001):
    return Bar(day, 10, 11, 9, 10, volume)


def payload(**kwargs):
    return BytesIO(json.dumps({"status": "OK", "adjusted": True, **kwargs}).encode())


class CsvTests(unittest.TestCase):
    def test_round_trip_sorts_and_deduplicates(self):
        with TemporaryDirectory() as directory:
            path = Path(directory) / "bars.csv"
            later = bar(DAY + timedelta(days=1))
            write_csv(path, {"lower": [later, bar(), later], "ABC": [bar()]})
            result = read_csv(path)
        self.assertEqual(list(result), ["ABC", "LOWER"])
        self.assertEqual(result["LOWER"], [bar(), later])

    def test_rejects_conflicting_duplicates(self):
        with TemporaryDirectory() as directory:
            path = Path(directory) / "bars.csv"
            path.write_text(
                "symbol,date,open,high,low,close,volume\n"
                "abc,2025-01-02,10,11,9,10,100\n"
                "ABC,2025-01-02,10,11,9,10,200\n",
                encoding="utf-8",
            )
            with self.assertRaisesRegex(ValueError, "ABC: conflicting bars"):
                read_csv(path)

    def test_failed_replacement_keeps_original_file(self):
        with TemporaryDirectory() as directory:
            path = Path(directory) / "bars.csv"
            write_csv(path, {"ABC": [bar()]})
            with self.assertRaises(ValueError):
                write_csv(path, {"ABC": [bar(), bar(volume=200)]})
            self.assertEqual(read_csv(path), {"ABC": [bar()]})

    def test_rejects_nonfinite_ohlcv(self):
        with self.assertRaises(ValueError):
            bar(volume=float("nan"))


class UniverseTests(unittest.TestCase):
    def test_equity_rules_use_only_current_and_past_sessions(self):
        history = [bar(DAY - timedelta(days=offset)) for offset in reversed(range(20))]
        later = bar(DAY + timedelta(days=1), volume=0)
        self.assertEqual(
            eligible_equities(
                {"ELIGIBLE": history + [later], "SHORT_HISTORY": history[1:],
                 "STALE": history[:-1] + [later]},
                DAY,
            ),
            ["ELIGIBLE"],
        )

    def test_ranks_spot_pairs_with_deterministic_ties(self):
        self.assertEqual(top_spot_pairs({"C": 20, "B": 30, "A": 20}, limit=2), ["B", "A"])


class ProviderTests(unittest.TestCase):
    @patch("backend.app.market_data.providers.time.sleep")
    @patch("backend.app.market_data.providers.urlopen")
    def test_massive_retries_one_grouped_session_and_uses_header_auth(self, request, sleep):
        request.side_effect = [
            HTTPError("", 429, "rate limited", {"Retry-After": "5"}, None),
            payload(results=[{"T": "XYZ", "o": 10, "h": 11, "l": 9, "c": 10, "v": 9}]),
        ]
        adapter = MassiveDaily("test-key", min_request_interval=0)
        self.assertEqual(adapter.fetch_session(DAY, now=NOW), {"XYZ": bar(volume=9)})
        self.assertEqual(request.call_count, 2)
        sent = request.call_args.args[0]
        self.assertIn("adjusted=true", sent.full_url)
        self.assertNotIn("test-key", sent.full_url)
        self.assertEqual(sent.get_header("Authorization"), "Bearer test-key")
        sleep.assert_called_once_with(5)

    @patch("backend.app.market_data.providers.urlopen")
    def test_massive_backfill_paginates_and_uses_eastern_session(self, request):
        request.side_effect = [
            payload(next_url="https://api.massive.com/second-page"),
            payload(results=[
                {"o": 10, "h": 11, "l": 9, "c": 10, "v": 9,
                 "t": int(datetime(2025, 1, 2, 5, tzinfo=timezone.utc).timestamp() * 1000)}
            ]),
        ]
        adapter = MassiveDaily("test-key", min_request_interval=0)
        self.assertEqual(adapter.fetch_history("ABC", DAY, DAY, now=NOW), [bar(volume=9)])
        self.assertEqual(request.call_count, 2)

    def test_massive_uses_eastern_date_to_check_completion(self):
        utc_next_day = datetime(2025, 1, 3, 2, tzinfo=timezone.utc)
        with self.assertRaisesRegex(ValueError, "midnight US Eastern"):
            MassiveDaily("test-key").fetch_session(DAY, now=utc_next_day)

    def test_ccxt_pages_closed_utc_bars_and_rejects_derivatives(self):
        exchange = Mock()
        exchange.id = "example"
        exchange.load_markets.return_value = {
            "BTC/USD": {"spot": True}, "BTC/USD:USD": {"spot": False}
        }
        start_ms = int(datetime(2025, 1, 2, tzinfo=timezone.utc).timestamp() * 1000)
        day_ms = 86_400_000
        exchange.fetch_ohlcv.side_effect = [
            [[start_ms, 10, 11, 9, 10, 9]],
            [[start_ms + day_ms, 10, 11, 9, 10, 9],
             [start_ms + day_ms * 2, 10, 11, 9, 10, 999]],
        ]
        adapter = CCXTDaily(exchange)
        output = adapter.fetch_history("BTC/USD", DAY, NOW.date(), now=NOW)
        self.assertEqual(output, [bar(volume=9), bar(DAY + timedelta(days=1), volume=9)])
        self.assertEqual(exchange.fetch_ohlcv.call_args.args[2], start_ms + day_ms)
        with self.assertRaisesRegex(ValueError, "not a spot pair"):
            adapter.fetch_history("BTC/USD:USD", DAY, NOW.date(), now=NOW)


if __name__ == "__main__":
    unittest.main()
