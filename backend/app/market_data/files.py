import csv
import os
from collections.abc import Mapping, Sequence
from datetime import date
from pathlib import Path
from tempfile import NamedTemporaryFile

from .models import Bar, normalize_symbol, ordered_bars

BAR_FIELDS = ("open", "high", "low", "close", "volume")
CSV_FIELDS = ("symbol", "date", *BAR_FIELDS)


def read_csv(path: str | Path) -> dict[str, list[Bar]]:
    """Read daily OHLCV, ordered by symbol and session."""
    series: dict[str, list[Bar]] = {}
    with Path(path).open(encoding="utf-8-sig", newline="") as stream:
        reader = csv.DictReader(stream)
        if reader.fieldnames is None or not set(CSV_FIELDS).issubset(reader.fieldnames):
            raise ValueError(f"{path} must contain {', '.join(CSV_FIELDS)}")
        for row in reader:
            try:
                symbol = normalize_symbol(row["symbol"])
                session = date.fromisoformat(row["date"])
                values = [float(row[field]) for field in BAR_FIELDS]
                bar = Bar(session, *values)
            except (AttributeError, TypeError, ValueError) as error:
                raise ValueError(f"{path} line {reader.line_num}: {error}") from error
            series.setdefault(symbol, []).append(bar)
    result = {}
    for symbol, bars in sorted(series.items()):
        try:
            result[symbol] = ordered_bars(bars)
        except ValueError as error:
            raise ValueError(f"{path}, {symbol}: {error}") from error
    return result


def write_csv(path: str | Path, series: Mapping[str, Sequence[Bar]]) -> None:
    """Replace the output atomically after the complete file has been written."""
    destination = Path(path)
    normalized: dict[str, list[Bar]] = {}
    for symbol, bars in series.items():
        normalized.setdefault(normalize_symbol(symbol), []).extend(bars)

    temporary_path = None
    try:
        with NamedTemporaryFile(
            mode="w", encoding="utf-8", newline="", dir=destination.parent, delete=False
        ) as stream:
            temporary_path = stream.name
            writer = csv.writer(stream)
            writer.writerow(CSV_FIELDS)
            for symbol, bars in sorted(normalized.items()):
                for bar in ordered_bars(bars):
                    writer.writerow(
                        (symbol, bar.session.isoformat(), bar.open, bar.high,
                         bar.low, bar.close, bar.volume)
                    )
        os.replace(temporary_path, destination)
    finally:
        if temporary_path is not None:
            Path(temporary_path).unlink(missing_ok=True)
