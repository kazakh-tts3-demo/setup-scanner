from datetime import date
import unittest

from backend.app.backtest.replay import ExecutionConfig, simulate_trade
from backend.app.market_data import Bar


class ReplayTests(unittest.TestCase):
    def test_daily_tie_goes_to_stop(self):
        bar = Bar(date(2026, 1, 2), 10, 14, 8, 11, 100)
        result = simulate_trade([bar], 9, 13, ExecutionConfig())
        self.assertEqual(result.outcome, "stop")
        self.assertEqual(result.net_r, -1)

    def test_gap_past_stop_fills_at_open(self):
        bars = [
            Bar(date(2026, 1, 2), 10, 11, 9.5, 10, 100),
            Bar(date(2026, 1, 3), 8, 10, 7, 9, 100),
        ]
        result = simulate_trade(bars, 9, 13, ExecutionConfig())
        self.assertEqual(result.exit_fill, 8)
        self.assertEqual(result.net_r, -2)

    def test_open_trade_does_not_get_an_invented_exit(self):
        bar = Bar(date(2026, 1, 2), 10, 11, 9.5, 10, 100)
        result = simulate_trade([bar], 9, 13, ExecutionConfig())
        self.assertEqual(result.outcome, "open")
        self.assertIsNone(result.net_r)
