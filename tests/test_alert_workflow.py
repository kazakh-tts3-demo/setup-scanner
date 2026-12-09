from dataclasses import asdict
from datetime import timedelta
import json
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory
import unittest

from backend.app.alerts.workflow import prepare_alerts
from backend.app.market_data import Bar, write_csv
from tests.test_detector import RULES, append


class AlertWorkflowTests(unittest.TestCase):
    def setUp(self):
        bars = append((10, 7.6, 8.5, 100), (17, 12, 16, 100))
        self.session = bars[-2].session
        self.series = {"EXAMPLE": bars}
        self.reference = {
            "EXAMPLE": {"sector": "SECTOR", "earnings_applicable": False, "data_rights": "display"},
        }
        for symbol, increment in (("SPY", 0.1), ("SECTOR", 0.2)):
            self.series[symbol] = []
            for day in range(70):
                session = self.session - timedelta(days=69 - day)
                price = 100 + day * increment
                self.series[symbol].append(Bar(session, price, price, price, price, 100))
            self.reference[symbol] = {"reference_only": True, "data_rights": "display"}

    def prepare(self, session=None, *, require_display=True):
        return prepare_alerts(
            self.series, session or self.session, RULES,
            reference=self.reference,
            subscribers=[{"chat_id": 123, "minimum_grade": "A+"}],
            chart_url="https://charts.example/{symbol}",
            require_display=require_display,
        )

    def test_synthetic_setup_emits_grade_and_link_without_future_target(self):
        deliveries = self.prepare()
        self.assertTrue(deliveries)
        for _, chat, message in deliveries:
            self.assertEqual(chat, "123")
            self.assertIn("Grade: A+", message)
            self.assertIn("https://charts.example/EXAMPLE", message)
        next_session = self.series["EXAMPLE"][-1].session
        target_deliveries = self.prepare(next_session)
        self.assertEqual([row[0].split(":")[-1] for row in target_deliveries], ["tp1_reached"])
        self.assertTrue({row[0] for row in deliveries}.isdisjoint(row[0] for row in target_deliveries))

    def test_intraday_touch_is_ignored_and_close_breach_emits_stop_and_invalidation(self):
        bars = append((10, 7.6, 8.5, 100), (17, 6.5, 9, 100), (9, 6, 6.5, 100))
        self.series["EXAMPLE"] = bars
        self.assertEqual(self.prepare(bars[-2].session), [])
        self.assertEqual(
            [row[0].split(":")[-1] for row in self.prepare(bars[-1].session)],
            ["stop_reached", "setup_invalidated"],
        )

    def test_missing_display_rights_block_delivery_but_allow_preview(self):
        self.reference["SECTOR"]["data_rights"] = "development"
        with self.assertRaisesRegex(ValueError, "display rights for SECTOR"):
            self.prepare()
        self.assertTrue(self.prepare(require_display=False))

    def test_missing_grading_evidence_suppresses_alert(self):
        del self.series["SPY"]
        self.assertEqual(self.prepare(require_display=False), [])

    def test_cli_preview_requires_no_bot_credentials(self):
        with TemporaryDirectory() as directory:
            root = Path(directory)
            archive = root / "bars.csv"
            reference = root / "reference.json"
            subscriptions = root / "subscriptions.json"
            rules = root / "rules.json"
            write_csv(archive, self.series)
            reference.write_text(json.dumps(self.reference))
            subscriptions.write_text(json.dumps([{"chat_id": 123, "minimum_grade": "A+"}]))
            rules.write_text(json.dumps(asdict(RULES)))
            result = subprocess.run(
                [sys.executable, "-m", "backend.app", "alerts", str(archive),
                 "--reference", str(reference), "--subscriptions", str(subscriptions),
                 "--detector-config", str(rules), "--session", self.session.isoformat(),
                 "--chart-url", "https://charts.example/{symbol}"],
                capture_output=True, text=True,
            )
            self.assertEqual(result.returncode, 0, result.stderr)
            preview = json.loads(result.stdout)["preview"]
            self.assertEqual(len(preview), len(self.prepare()))
