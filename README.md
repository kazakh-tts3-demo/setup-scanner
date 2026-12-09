# Setup Scanner

A command-line prototype for detecting long Wyckoff setups on completed daily bars and replaying their entries. Python 3.10 or newer runs the offline CLI and tests. The planned deployment target is Python 3.12.

## Run locally

```bash
python -m unittest discover -v
python -m backend.app --help
python -m backend.app scan bars.csv --session 2026-11-27 --equities
python -m backend.app backtest bars.csv --fee-bps 5 --slippage-bps 10 --output report.json
```

The CSV header is `symbol,date,open,high,low,close,volume`. Use ISO session dates and closed candles. For the equity filter, supply a dataset already limited to the intended listings. The filter checks that the latest close exceeds $5 and the last 20 sessions average more than $5 million in dollar volume. A scan lists events newly confirmed on the requested session and symbols missing a bar for that session.

You can override detector defaults by passing `--detector-config detector.json` with a JSON object containing fields from `DetectorConfig`. Change `rule_version` when changing signal rules.

## Add reference data

Include benchmark and sector candles in the input CSV. Pass `--reference reference.json` to map instruments to those series, mark reference-only symbols, and supply dates already available at the time of each signal.

```json
{
  "SPY": {"reference_only": true},
  "XLK": {"reference_only": true},
  "EXAMPLE": {
    "benchmark": "SPY",
    "sector": "XLK",
    "sessions": ["2026-11-30", "2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04"],
    "earnings_snapshots": {"2026-11-27": ["2026-12-03"]}
  },
  "BTC/USDT": {"benchmark": "BTC/USDT", "earnings_applicable": false}
}
```

Use exchange trading dates in `sessions`. Each earnings snapshot is the list of upcoming earnings dates known on its key date. An empty snapshot means the calendar was available and showed no events. Missing checklist evidence is reported as unknown and leaves the setup ungraded.

## Fetch solo-development data

```bash
python -m backend.app fetch-history massive AAPL 2024-01-01 2026-11-27 aapl.csv
python -m backend.app fetch-equity-session 2026-11-27 us-session.csv
python -m pip install ccxt
python -m backend.app fetch-history ccxt BTC/USDT 2024-01-01 2026-11-27 btc.csv --exchange kraken
```

Massive requires `MASSIVE_API_KEY` in the environment. Exchange access and history depend on the provider. The adapters mark their data as development-only. Confirm rights before using data in a shared product.

The grouped session export contains one day of bars. Use `--extend-archive`
to merge a fetched session into an existing history file before scanning.

## Interpret the report

A signal uses the confirming close. The replay enters at the next session open, skips entries outside the original stop and TP1, models opening gaps, and assumes the stop occurs first if both levels are touched after the open on one bar. Net R divides P&L after fees and slippage by the risk from the actual entry fill to the planned stop. The TP1 rate uses resolved trades. Unresolved trades and untriggered setups remain visible. Historical results reflect the universe supplied in the CSV. Use historical membership and delisted symbols to measure survivorship effects.

Not investment advice.

## Telegram alerts

Use `alerts` to preview one completed session from an updated OHLCV archive. Use
the same benchmark, sector, and earnings settings as the backtest. Supply a
subscriptions JSON file with entries such as
`[{"chat_id": 123456, "minimum_grade": "A"}]`. Each subscriber first starts a
conversation with the Telegram bot.

```bash
python -m backend.app alerts bars.csv --session 2026-11-27 \
  --reference reference.json --subscriptions subscriptions.json \
  --chart-url 'https://your-chart-host.example/symbol/{symbol}'
```

The chart URL should point to a chart service you already operate. Add the
optional `{setup_id}` placeholder if your service supports setup-specific URLs. Set
`TELEGRAM_BOT_TOKEN` and add `--deliver alerts.sqlite3` to send. For each
symbol, benchmark and sector used by an alert, set `"data_rights": "display"`
on its reference entry only when that input may be used in shared alerts.
CSV exports require a separate reference manifest because the CSV format
contains no provider or data-rights metadata.

For scheduled operation, run the same command from a scheduler after the
archive has refreshed, replacing `--session` with `--market equities` or
`--market crypto`. It selects the previous calendar day in New York or UTC.
Use a separate archive for each market. A session with no matching bars sends
no new alerts. Schedule `python -m backend.app deliver-alerts alerts.sqlite3`
separately to process rate-limited retries. Keep the database across runs.

The queue deduplicates by event and chat. A timeout or uncertain response stays
in `ambiguous`. An interrupted send may stay in `sending`. Both require checking
the recipient chat before any manual delivery. Telegram is tested with mocked
requests and needs a configured bot and authorized market data for live use.
