from dataclasses import replace
from datetime import date, timedelta
import unittest

from backend.app.market_data.models import Bar
from backend.app.scanner import DetectorConfig, scan


RULES = DetectorConfig(
    decline_lookback=4, atr_period=3, climax_volume_period=4,
    rally_window=2, range_min_bars=7, volume_period=3, test_window=4,
)


def bars(*values: tuple[float, float, float, float], start: int = 0) -> list[Bar]:
    first = date(2024, 1, 1)
    return [
        Bar(first + timedelta(days=index), close, high, low, close, volume)
        for index, (high, low, close, volume) in enumerate(values, start)
    ]


RANGE = bars(
    (21, 19, 20, 100),
    (21, 18, 19, 100),
    (20, 16, 17, 100),
    (18, 14, 15, 100),
    (16, 8, 10, 300),  # Selling climax
    (15, 10, 13, 110),  # Highest high of the rally window
    (14, 10, 12, 100),  # The rally becomes known
    (11, 8.2, 10, 100),  # Secondary test
    (12, 10, 11, 100),
    (11, 8.1, 10, 100),  # Distinct second test
    (12, 10, 11, 100),  # Range confirmed
)


def append(*values: tuple[float, float, float, float]) -> list[Bar]:
    return RANGE + bars(*values, start=len(RANGE))


class DetectorTests(unittest.TestCase):
    def test_shallow_spring_through_strength_and_pullback(self) -> None:
        history = append(
            (12, 7.5, 9, 100),  # Type 3 spring
            (17, 12.5, 16, 160),  # Sign of strength
            (16, 12, 15, 90),  # Pullback
            (17, 14, 16, 110),  # Pullback confirmed
            (9, 7, 7.2, 100),  # Setup invalidated on the close
        )
        setup, = scan(iter(history), RULES, symbol="EXAMPLE")
        self.assertEqual(setup.symbol, "EXAMPLE")
        self.assertEqual(setup.direction, "long")
        self.assertEqual(setup.range_low, 8)
        self.assertEqual(setup.range_high, 15)
        self.assertEqual(setup.spring_type, 3)
        self.assertEqual(setup.spring_low, 7.5)
        self.assertEqual(setup.range_end, history[10].session)
        self.assertEqual(setup.entry, 9)
        self.assertEqual(setup.trigger_date, history[11].session)
        self.assertEqual(setup.status, "invalidated")
        self.assertEqual(
            [event.kind for event in setup.events],
            ["prior_decline", "selling_climax", "automatic_rally", "secondary_test",
             "support_test", "range_confirmed", "spring", "trigger",
             "sign_of_strength", "last_point_of_support", "invalidation"],
        )
        rally = setup.events[2]
        self.assertEqual(rally.date, history[5].session)
        self.assertEqual(rally.confirmed_date, history[6].session)
        pullback = setup.events[-2]
        self.assertEqual(pullback.date, history[13].session)
        self.assertEqual(pullback.confirmed_date, history[14].session)

    def test_deeper_spring_waits_for_confirmed_low_volume_test(self) -> None:
        history = append(
            (12, 5, 7, 200),  # Breach does not reclaim
            (12, 7, 9, 120),  # Reclaim
            (11, 6, 9, 100),  # Test candidate
            (12, 8, 11, 110),  # Test confirmed
        )
        before, = scan(history[:-1], RULES)
        self.assertEqual(before.status, "forming")
        self.assertIsNone(before.trigger_date)
        setup, = scan(history, RULES)
        self.assertEqual(setup.spring_type, 2)
        spring, test, trigger = setup.events[-3:]
        self.assertEqual(spring.date, history[11].session)
        self.assertEqual(spring.confirmed_date, history[12].session)
        self.assertEqual(test.date, history[13].session)
        self.assertEqual(trigger.confirmed_date, history[14].session)
        self.assertEqual(setup.entry, 11)

    def test_failed_reclaim_rejects_type_one(self) -> None:
        rules = replace(RULES, reclaim_window=2)
        history = append((10, 6, 7, 250), (9, 5, 6, 130), (9, 5, 7, 150))
        setup, = scan(history, rules)
        self.assertEqual(setup.status, "invalidated")
        self.assertEqual(setup.spring_type, 1)
        self.assertEqual(setup.spring_low, 5)
        self.assertIsNone(setup.entry)
        self.assertEqual(setup.events[-1].kind, "breakdown")

    def test_type_two_expires_without_a_test(self) -> None:
        history = append((12, 5, 9, 200), *((12, 8, 10, 100),) * 5)
        setup, = scan(history, RULES)
        self.assertEqual(setup.status, "expired")
        self.assertEqual(setup.spring_type, 2)
        self.assertEqual(setup.events[-1].kind, "test_expired")
        self.assertIsNone(setup.entry)

    def test_prefix_matches_full_history_as_of_each_session(self) -> None:
        history = append((12, 5, 9, 200), (11, 6, 8, 100), (12, 8, 11, 110))
        full = scan(history, RULES)
        for index, bar in enumerate(history, 1):
            prefix = scan(history[:index], RULES)
            expected = [
                [event for event in setup.events if event.confirmed_date <= bar.session]
                for setup in full
                if setup.events[0].confirmed_date <= bar.session
            ]
            self.assertEqual([setup.events for setup in prefix], expected)
            for setup in prefix:
                if setup.trigger_date is not None:
                    self.assertLessEqual(setup.trigger_date, bar.session)

    def test_rejects_duplicate_or_out_of_order_sessions(self) -> None:
        with self.assertRaisesRegex(ValueError, "strictly increasing"):
            scan([RANGE[0], RANGE[0]], RULES)


if __name__ == "__main__":
    unittest.main()
