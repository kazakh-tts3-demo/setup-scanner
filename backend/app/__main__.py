"""Run the daily scanner against archived OHLCV bars."""

import argparse
from dataclasses import asdict
from datetime import date, datetime, timedelta
import json
import os
from pathlib import Path
from zoneinfo import ZoneInfo

from backend.app.backtest.replay import ExecutionConfig
from backend.app.backtest.report import build_report
from backend.app.market_data import CCXTDaily, MassiveDaily, eligible_equities, read_csv, write_csv
from backend.app.scanner import DetectorConfig, scan


def json_value(value):
    if isinstance(value, date):
        return value.isoformat()
    raise TypeError(f"Cannot encode {type(value).__name__}")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)
    replay = commands.add_parser("backtest", help="Replay daily OHLCV from a CSV file")
    daily = commands.add_parser("scan", help="Scan CSV data through a completed session")
    for command in (replay, daily):
        command.add_argument("input", type=Path)
        command.add_argument("--output", type=Path)
        command.add_argument("--detector-config", type=Path)
    daily.add_argument("--session", type=date.fromisoformat, required=True)
    daily.add_argument("--equities", action="store_true", help="Apply the price and liquidity filters")
    replay.add_argument("--reference", type=Path, help="JSON map of symbols to benchmark and sector settings")
    replay.add_argument("--fee-bps", type=float, default=0)
    replay.add_argument("--slippage-bps", type=float, default=0)
    fetch = commands.add_parser("fetch-history", help="Write development-provider history to CSV")
    fetch.add_argument("provider", choices=("massive", "ccxt"))
    fetch.add_argument("symbol")
    fetch.add_argument("start", type=date.fromisoformat)
    fetch.add_argument("end", type=date.fromisoformat)
    fetch.add_argument("output", type=Path)
    fetch.add_argument("--exchange", help="Fixed CCXT exchange ID for this pair")
    snapshot = commands.add_parser("fetch-equity-session", help="Export one US equity session")
    snapshot.add_argument("session", type=date.fromisoformat, help="Completed New York session date")
    snapshot.add_argument("output", type=Path)
    snapshot.add_argument("--extend-archive", action="store_true", help="Merge the session into existing history")
    alerts = commands.add_parser("alerts", help="Preview, queue, or deliver one session of alerts")
    alerts.add_argument("input", type=Path)
    alerts.add_argument("--reference", type=Path, required=True)
    alerts.add_argument("--subscriptions", type=Path, required=True)
    alerts.add_argument("--detector-config", type=Path)
    alerts.add_argument("--chart-url", required=True, help="HTTPS URL template with {symbol}")
    dates = alerts.add_mutually_exclusive_group(required=True)
    dates.add_argument("--session", type=date.fromisoformat)
    dates.add_argument("--market", choices=("equities", "crypto"), help="Use yesterday in the market timezone")
    alerts.add_argument("--equities", action="store_true", help="Apply the equity universe filters")
    alerts.add_argument("--deliver", type=Path, metavar="OUTBOX", help="Queue and deliver via a local SQLite outbox")
    drain = commands.add_parser("deliver-alerts", help="Process due retries in an existing alert outbox")
    drain.add_argument("outbox", type=Path)
    args = parser.parse_args()

    try:
        if args.command == "fetch-history":
            fetch_history(args)
            return
        if args.command == "fetch-equity-session":
            bars = massive_provider().fetch_session(args.session)
            archive = read_csv(args.output) if args.extend_archive and args.output.exists() else {}
            for symbol, bar in bars.items():
                archive.setdefault(symbol, []).append(bar)
            write_csv(args.output, archive)
            return
        if args.command == "deliver-alerts":
            if not args.outbox.is_file():
                raise ValueError("Alert outbox does not exist")
            print(json.dumps(deliver_alerts(args.outbox)))
            return
        config = DetectorConfig(**json.loads(args.detector_config.read_text())) if args.detector_config else None
        series = read_csv(args.input)
        if args.command == "scan":
            report = scan_session(series, args.session, config, equities=args.equities)
        elif args.command == "alerts":
            report = run_alerts(args, series, config)
        else:
            reference = json.loads(args.reference.read_text()) if args.reference else None
            report = build_report(
                series, ExecutionConfig(args.fee_bps, args.slippage_bps), config, reference,
            )
        result = json.dumps(report, default=json_value, indent=2, allow_nan=False) + "\n"
        if getattr(args, "output", None):
            args.output.write_text(result)
        else:
            print(result, end="")
    except (OSError, ValueError, TypeError, RuntimeError, ImportError) as error:
        parser.error(str(error))


def fetch_history(args):
    if args.provider == "massive":
        provider = massive_provider()
    else:
        if not args.exchange:
            raise ValueError("--exchange is required for CCXT")
        provider = CCXTDaily.from_exchange_id(args.exchange)
    bars = provider.fetch_history(args.symbol, args.start, args.end)
    write_csv(args.output, {args.symbol: bars})


def massive_provider():
    api_key = os.environ.get("MASSIVE_API_KEY")
    if not api_key:
        raise ValueError("Set MASSIVE_API_KEY to fetch equity data")
    return MassiveDaily(api_key)


def run_alerts(args, series, config):
    from backend.app.alerts.workflow import prepare_alerts

    session = args.session
    if session is None:
        zone = "America/New_York" if args.market == "equities" else "UTC"
        session = datetime.now(ZoneInfo(zone)).date() - timedelta(days=1)
    deliveries = prepare_alerts(
        series, session, config,
        reference=json.loads(args.reference.read_text()),
        subscribers=json.loads(args.subscriptions.read_text()),
        chart_url=args.chart_url,
        equities=args.equities or args.market == "equities",
        require_display=args.deliver is not None,
    )
    report = {"session": session, "eligible_deliveries": len(deliveries)}
    if args.deliver is None:
        messages = {event_id: message for event_id, _, message in deliveries}
        report["preview"] = [
            {"event_id": event_id, "message": message} for event_id, message in messages.items()
        ]
        return report
    report["delivery"] = deliver_alerts(args.deliver, deliveries)
    return report


def deliver_alerts(path, deliveries=()):
    from backend.app.alerts.outbox import Outbox
    from backend.app.alerts.telegram import TelegramClient

    token = os.environ.get("TELEGRAM_BOT_TOKEN")
    if not token:
        raise ValueError("Set TELEGRAM_BOT_TOKEN to deliver alerts")
    client = TelegramClient(token)
    outbox = Outbox(path)
    outbox.enqueue(deliveries)
    return {"processed": outbox.drain(client), "queue": outbox.status()}


def scan_session(series, session, config, *, equities=False):
    records = []
    missing = []
    eligible = set(eligible_equities(series, session)) if equities else series.keys()
    for symbol, bars in sorted(series.items()):
        available = [bar for bar in bars if bar.session <= session]
        if not available or available[-1].session != session:
            missing.append(symbol)
            continue
        if symbol not in eligible:
            continue
        for setup in scan(available, config, symbol=symbol):
            if any(event.confirmed_date == session for event in setup.events):
                records.append(asdict(setup))
    return {"session": session, "setups_with_events": records, "missing_session": missing}


if __name__ == "__main__":
    main()
