from dataclasses import replace
from datetime import date, timedelta
import unittest

from backend.app.market_data.models import Bar
from backend.app.scanner import ShortDetectorConfig, scan_short


RULES = ShortDetectorConfig(
    advance_lookback=4, atr_period=3, climax_volume_period=4,
    reaction_window=2, range_min_bars=7, volume_period=3, test_window=4,
)


def bars(*values: tuple[float, float, float, float], start: int = 0) -> list[Bar]:
    first = date(2024, 1, 1)
    return [
        Bar(first + timedelta(days=index), close, high, low, close, volume)
        for index, (high, low, close, volume) in enumerate(values, start)
    ]


# Build a distribution range: advance, buying climax, automatic reaction,
# secondary test near range_high, then a second resistance test, confirmed range.
RANGE = bars(
    (10, 8, 9, 100),
    (11, 9, 10, 100),
    (12, 10, 11, 100),
    (14, 12, 13, 100),
    (22, 16, 20, 300),  # Buying climax
    (20, 14, 16, 110),  # Lowest low of the reaction window
    (19, 15, 17, 100),  # The reaction becomes known
    (21, 18, 19.5, 100),  # Secondary test near range_high (22)
    (19, 16, 18, 100),
    (21, 18, 19.6, 100),  # Distinct second resistance test
    (19, 16, 17, 100),  # Range confirmed
)


def append(*values: tuple[float, float, float, float]) -> list[Bar]:
    return RANGE + bars(*values, start=len(RANGE))


class ShortDetectorTests(unittest.TestCase):
    def test_shallow_upthrust_through_weakness_and_supply(self) -> None:
        history = append(
            (23, 17, 21, 100),  # Type 3 upthrust (shallow breach above 22, low volume)
            (16, 10, 11, 160),  # Sign of weakness (close < range_low 14, high volume)
            (17, 14, 16, 90),  # Rally back (potential LPSY)
            (16, 13, 14, 110),  # LPSY confirmed
            (24, 21, 23.5, 100),  # Setup invalidated on the close (> spring_high 23)
        )
        setup, = scan_short(iter(history), RULES, symbol="EXAMPLE")
        self.assertEqual(setup.symbol, "EXAMPLE")
        self.assertEqual(setup.direction, "short")
        self.assertEqual(setup.range_high, 22)
        self.assertEqual(setup.range_low, 14)
        self.assertEqual(setup.spring_type, 3)
        self.assertEqual(setup.spring_high, 23)
        self.assertEqual(setup.range_end, history[10].session)
        self.assertEqual(setup.entry, 21)
        self.assertEqual(setup.trigger_date, history[11].session)
        self.assertEqual(setup.status, "invalidated")
        self.assertEqual(
            [event.kind for event in setup.events],
            ["prior_advance", "buying_climax", "automatic_reaction", "secondary_test",
             "resistance_test", "range_confirmed", "upthrust", "trigger",
             "sign_of_weakness", "last_point_of_supply", "invalidation"],
        )
        reaction = setup.events[2]
        self.assertEqual(reaction.date, history[5].session)
        self.assertEqual(reaction.confirmed_date, history[6].session)
        supply = setup.events[-2]
        self.assertEqual(supply.date, history[13].session)
        self.assertEqual(supply.confirmed_date, history[14].session)

    def test_deeper_upthrust_waits_for_confirmed_high_volume_test(self) -> None:
        history = append(
            (27, 17, 23, 200),  # Breach does not reclaim (deep penetration)
            (22, 17, 21, 120),  # Reclaim below range_high
            (25, 20, 22, 100),  # Test candidate (pivot high)
            (21, 17, 18, 110),  # Test confirmed
        )
        before, = scan_short(history[:-1], RULES)
        self.assertEqual(before.status, "forming")
        self.assertIsNone(before.trigger_date)
        setup, = scan_short(history, RULES)
        self.assertEqual(setup.spring_type, 2)
        upthrust, test, trigger = setup.events[-3:]
        self.assertEqual(upthrust.date, history[11].session)
        self.assertEqual(upthrust.confirmed_date, history[12].session)
        self.assertEqual(test.date, history[13].session)
        self.assertEqual(trigger.confirmed_date, history[14].session)
        self.assertEqual(setup.entry, 18)

    def test_continued_breakout_rejects_type_one(self) -> None:
        rules = replace(RULES, reclaim_window=2)
        history = append((24, 19, 23, 250), (25, 22, 24, 130), (26, 22, 23, 150))
        setup, = scan_short(history, rules)
        self.assertEqual(setup.status, "invalidated")
        self.assertEqual(setup.spring_type, 1)
        self.assertEqual(setup.spring_high, 26)
        self.assertIsNone(setup.entry)
        self.assertEqual(setup.events[-1].kind, "breakout")

    def test_type_two_expires_without_a_test(self) -> None:
        history = append((27, 17, 21, 200), *((21, 17, 19, 100),) * 5)
        setup, = scan_short(history, RULES)
        self.assertEqual(setup.status, "expired")
        self.assertEqual(setup.spring_type, 2)
        self.assertEqual(setup.events[-1].kind, "test_expired")
        self.assertIsNone(setup.entry)

    def test_prefix_matches_full_history_as_of_each_session(self) -> None:
        history = append((27, 17, 21, 200), (25, 20, 22, 100), (21, 17, 18, 110))
        full = scan_short(history, RULES)
        for index, bar in enumerate(history, 1):
            prefix = scan_short(history[:index], RULES)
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
            scan_short([RANGE[0], RANGE[0]], RULES)


if __name__ == "__main__":
    unittest.main()
