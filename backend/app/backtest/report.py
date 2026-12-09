"""Join detector signals, point-in-time grades, and simulated outcomes."""

from bisect import bisect_right
from collections import defaultdict
from dataclasses import asdict
from statistics import mean

from backend.app.scanner import scan
from backend.app.strategy.signal import evaluate_signal

from .replay import ExecutionConfig, simulate_trade


def build_report(series, execution: ExecutionConfig, detector_config=None, reference=None):
    reference = reference or {}
    rows = []
    untriggered = []
    setup_count = 0
    status_counts = defaultdict(int)
    for symbol, bars in sorted(series.items()):
        settings = reference.get(symbol, {})
        if settings.get("reference_only", False):
            continue
        sessions = [bar.session for bar in bars]
        setups = scan(bars, detector_config, symbol=symbol)
        for setup in setups:
            setup_count += 1
            status_counts[setup.status] += 1
            if setup.trigger_date is None:
                untriggered.append(asdict(setup))
                continue
            next_index = bisect_right(sessions, setup.trigger_date)
            try:
                levels, grade = evaluate_signal(setup, bars[:next_index], series, settings)
            except ValueError as error:
                rows.append({
                    "setup": asdict(setup),
                    "grade": None,
                    "level_error": str(error),
                    "trade": {"outcome": "invalid_levels", "net_r": None},
                })
                continue

            trade = simulate_trade(bars[next_index:], levels.stop, levels.tp1, execution)
            rows.append({
                "setup": asdict(setup),
                "levels": asdict(levels),
                "grade": asdict(grade),
                "trade": asdict(trade),
            })

    groups = defaultdict(list)
    for row in rows:
        setup = row["setup"]
        grade = (row["grade"] or {}).get("grade") or "ungraded"
        for dimension, key in (
            ("year", setup["trigger_date"].year),
            ("grade", grade),
            ("spring_type", setup["spring_type"]),
        ):
            groups[(dimension, str(key))].append(row["trade"])

    summary = []
    for (dimension, key), outcomes in sorted(groups.items()):
        resolved = [trade for trade in outcomes if trade["outcome"] in {"stop", "tp1"}]
        summary.append({
            "dimension": dimension,
            "value": key,
            "triggered_setups": len(outcomes),
            "resolved_trades": len(resolved),
            "tp1_before_stop_rate": (
                sum(trade["outcome"] == "tp1" for trade in resolved) / len(resolved)
                if resolved else None
            ),
            "average_net_r": mean(trade["net_r"] for trade in resolved) if resolved else None,
        })

    return {
        "assumptions": {
            **asdict(execution),
            "entry": "next session open",
            "same_bar_tie": "stop",
            "universe": "symbols and sessions supplied in the input",
            "earnings": "uses dated calendar snapshots when supplied",
        },
        "setup_count": setup_count,
        "status_counts": dict(status_counts),
        "summary": summary,
        "signals": rows,
        "untriggered_setups": untriggered,
    }

