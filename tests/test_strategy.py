import unittest
from dataclasses import replace
from datetime import date, timedelta

from backend.app.market_data.models import Bar
from backend.app.strategy import (
    GradeInputs,
    calculate_levels,
    calculate_position_size,
    evaluate_context,
    grade_setup,
)


PASSING_INPUTS = GradeInputs(
    market_trend=True,
    sector_strength=True,
    relative_strength=True,
    volume_behavior=True,
    event_risk=True,
    structure=True,
    spring_quality=True,
    reward_to_risk=3.0,
)


class GradeTests(unittest.TestCase):
    def test_grade_uses_optional_misses_and_requires_mandatory_checks(self):
        for changes, expected in (
            ({}, "A+"),
            ({"event_risk": False}, "A"),
            ({"event_risk": False, "market_trend": False}, "B"),
            ({"event_risk": False, "market_trend": False, "relative_strength": False}, None),
            ({"structure": False}, None),
            ({"spring_quality": False}, None),
            ({"reward_to_risk": 2.99}, None),
        ):
            with self.subTest(changes=changes):
                result = grade_setup(replace(PASSING_INPUTS, **changes))
                self.assertEqual(result.grade, expected)
                self.assertEqual(result.alert_eligible, expected is not None)

    def test_unknown_historical_context_stays_unknown(self):
        grade = grade_setup(replace(PASSING_INPUTS, sector_strength=None))
        self.assertIsNone(grade.grade)
        self.assertFalse(grade.alert_eligible)
        sector_check = next(check for check in grade.checks if check.name == "sector_strength")
        self.assertIsNone(sector_check.passed)

    def test_historical_context_is_causal(self):
        dates = [date(2024, 1, 1) + timedelta(days=day) for day in range(71)]
        benchmark = [self.bar(session, 100 + i) for i, session in enumerate(dates)]
        sector = [self.bar(session, 100 + i * 2) for i, session in enumerate(dates)]
        instrument = [self.bar(dates[i], price, volume) for i, price, volume in (
            (64, 40, 10), (65, 50, 30), (66, 45, 10), (67, 65, 20), (68, 1, 500),
        )]
        options = dict(
            as_of=dates[67],
            range_start=dates[64],
            range_end=dates[66],
            upcoming_sessions=[dates[67] + timedelta(days=i) for i in range(1, 7)],
            earnings_dates=[dates[67] + timedelta(days=5)],
        )
        full = evaluate_context(**options, instrument=instrument, benchmark=benchmark, sector=sector)
        prefix = evaluate_context(
            **options, instrument=instrument[:4], benchmark=benchmark[:68], sector=sector[:68],
        )
        self.assertEqual(full, prefix)
        self.assertTrue(full.market_trend)
        self.assertTrue(full.sector_strength)
        self.assertTrue(full.relative_strength)
        self.assertTrue(full.volume_behavior)
        self.assertFalse(full.event_risk)

    def test_event_risk_respects_session_coverage(self):
        day = date(2025, 1, 2)
        upcoming = [day + timedelta(days=i) for i in (1, 4, 5, 6, 7)]
        self.assertIsNone(evaluate_context(day, day, [], upcoming_sessions=upcoming).event_risk)
        self.assertTrue(evaluate_context(
            day, day, [], upcoming_sessions=upcoming, earnings_dates=[],
        ).event_risk)
        self.assertIsNone(evaluate_context(
            day, day, [], upcoming_sessions=upcoming[:2], earnings_dates=[],
        ).event_risk)
        self.assertTrue(evaluate_context(day, day, [], earnings_applicable=False).event_risk)

    @staticmethod
    def bar(session, close, volume=100):
        return Bar(session, close, close, close, close, volume)


class LevelTests(unittest.TestCase):
    def test_levels_and_position_sizing(self):
        levels = calculate_levels(12, 9.5, 2, 10, 21)
        self.assertEqual((levels.stop, levels.tp1, levels.tp2), (9, 21, 32))
        self.assertEqual(levels.risk, 3)
        self.assertEqual(levels.tp1_r, 3)
        self.assertAlmostEqual(levels.tp2_r, 20 / 3)
        self.assertEqual(calculate_position_size(30_000, 1, levels.entry, levels.stop), 100)

    def test_late_entry_preserves_targets_and_fails_reward_check(self):
        levels = calculate_levels(22, 9.5, 2, 10, 21)
        self.assertLess(levels.tp1_r, 0)
        self.assertIsNone(grade_setup(replace(PASSING_INPUTS, reward_to_risk=levels.tp1_r)).grade)

    def test_impossible_prices_are_rejected(self):
        with self.assertRaises(ValueError):
            calculate_levels(12, 10, 2, 10, 21)
        with self.assertRaises(ValueError):
            calculate_position_size(30_000, 1, 10, 10)
