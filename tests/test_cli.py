from dataclasses import asdict, replace
import json
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

from backend.app.__main__ import main
from backend.app.market_data import Bar, read_csv, write_csv
from tests.test_detector import RULES, append


class ScannerCliTests(unittest.TestCase):
    def test_equity_archive_refresh_is_idempotent(self):
        first, second = [Bar(**asdict(bar)) for bar in append()[:2]]
        with TemporaryDirectory() as tmp:
            data = Path(tmp) / "bars.csv"
            write_csv(data, {"EXAMPLE": [first]})
            args = ["scanner", "fetch-equity-session", second.session.isoformat(),
                    str(data), "--extend-archive"]
            with patch.object(sys, "argv", args), patch("backend.app.__main__.massive_provider") as provider:
                provider.return_value.fetch_session.return_value = {"EXAMPLE": second}
                main()
                main()
            self.assertEqual(read_csv(data), {"EXAMPLE": [first, second]})

    def test_backtest_and_session_scan_use_the_same_entry_signal(self):
        fixture = append((12, 7.5, 9, 100), (17, 12.5, 16, 160))
        fixture[-1] = replace(fixture[-1], open=13)
        signal_session = fixture[-2].session.isoformat()
        with TemporaryDirectory() as tmp:
            data = Path(tmp) / "bars.csv"
            rules = Path(tmp) / "rules.json"
            write_csv(data, {"EXAMPLE": [Bar(**asdict(bar)) for bar in fixture]})
            rules.write_text(json.dumps(asdict(RULES)))
            args = [str(data), "--detector-config", str(rules)]
            report = self.run_cli("backtest", *args)
            daily = self.run_cli("scan", *args, "--session", signal_session)

        row, = report["signals"]
        self.assertEqual(row["setup"]["trigger_date"], signal_session)
        self.assertEqual(row["trade"]["entry_date"], fixture[-1].session.isoformat())
        self.assertEqual(row["trade"]["entry_fill"], 13)
        self.assertEqual(row["trade"]["outcome"], "tp1")
        self.assertEqual(row["setup"]["entry"], 9)
        self.assertIsNone(row["grade"]["grade"])
        self.assertEqual(daily["setups_with_events"][0]["events"][-1]["kind"], "trigger")

    def run_cli(self, *arguments):
        proc = subprocess.run(
            [sys.executable, "-m", "backend.app", *arguments],
            text=True,
            capture_output=True,
        )
        self.assertEqual(proc.returncode, 0, proc.stderr)
        return json.loads(proc.stdout)
