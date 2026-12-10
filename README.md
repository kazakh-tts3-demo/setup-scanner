# Setup Scanner — Wyckoff Pattern Detection Platform

A professional trading analysis platform that automatically detects **Wyckoff accumulation and distribution patterns** in stock market data, with a full-featured trading journal, real-time charts, risk management, and portfolio analytics.

## Features

### Pattern Detection
- **Wyckoff Method Scanner** — Automatically detects accumulation springs and distribution upthrusts
- **Pattern Grading** — A+ to C grades based on 8 quality checks (structure, volume, R:R, trend alignment, etc.)
- **Spring Type Classification** — Types 1-3 based on penetration depth and volume signature
- **Real-time Scanning** — Scheduled daily scans with WebSocket notifications

### Trading Journal
- **Full Trade Lifecycle** — Track entries, exits, stops, P&L, and R-multiples
- **Advanced Statistics** — Sharpe ratio, max drawdown, R-distribution, monthly returns heatmap
- **Pattern Performance** — Win rate analysis by grade, direction, and spring type
- **Bulk Operations** — Multi-select for batch close/delete

### Charts & Visualization
- **TradingView Charts** — Professional candlestick charts powered by lightweight-charts v5
- **Multi-Timeframe** — Daily, Weekly, Monthly views
- **Technical Indicators** — SMA (20/50/200), RSI 14
- **Drawing Tools** — Horizontal lines, trend lines, annotations (persisted to DB)
- **Trade Replay** — Step through historical bars with play/pause and speed control
- **Multi-Chart Layout** — View 4 charts simultaneously
- **Symbol Comparison** — Overlay 2-10 symbols normalized to 100

### Risk Management
- **Portfolio Exposure** — Long/short/net exposure tracking
- **Sector Concentration** — Heatmap of sector allocations
- **Position Sizing** — Kelly criterion and fixed-risk calculators
- **Value at Risk** — Daily VaR estimation
- **Correlation Matrix** — Return correlation heatmap between symbols

### Alerts & Automation
- **Price Alerts** — Set above/below price targets
- **Telegram Notifications** — Get alerted when new setups are detected
- **Auto-fetch Pipeline** — Automated daily data fetch, scan, and alert workflow
- **Watchlist Alerts** — Notify when watchlist symbols get new setups

### Security
- **Two-Factor Authentication** — TOTP-based 2FA with QR code setup
- **Session Management** — View and revoke active sessions
- **Audit Log** — Track all security-relevant actions
- **Rate Limiting** — Protection against brute force attacks
- **JWT Authentication** — Secure token-based auth with auto-refresh

### Additional Features
- **Trading Calendar** — Monthly view with trade P&L per day
- **Performance Attribution** — Returns by symbol, direction, grade, month, weekday
- **Sector Analysis** — 11 sector ETFs with relative performance
- **Data Quality Checker** — Detect gaps, duplicates, stale data
- **CSV/JSON Export** — Export setups, trades, and market data
- **Dark/Light Theme** — Toggle with keyboard shortcut
- **PWA Support** — Install as a desktop/mobile app
- **Onboarding Tour** — Guided walkthrough for new users

## Tech Stack

| Layer | Technology |
|-------|-----------|
| **Backend** | Python 3.10, FastAPI, SQLAlchemy (async), PostgreSQL |
| **Frontend** | React 19, TypeScript, TailwindCSS v4, Vite 8 |
| **Charts** | TradingView lightweight-charts v5 |
| **Auth** | JWT (python-jose), bcrypt, TOTP 2FA |
| **Real-time** | WebSocket (native FastAPI) |
| **Deployment** | Docker Compose, Nginx, GitHub Actions CI |

## Quick Start

### Prerequisites
- Docker & Docker Compose
- Node.js 20+ (for local dev)
- Python 3.10+ (for local dev)

### Option 1: Docker (Recommended)

```bash
git clone https://github.com/kazakh-tts3-demo/setup-scanner.git
cd setup-scanner

cp .env.example .env
# Edit .env with your settings

docker-compose up -d
# Open http://localhost in your browser
```

### Option 2: Local Development

```bash
# Start PostgreSQL
docker run -d --name trading-postgres \
  -e POSTGRES_USER=trader \
  -e POSTGRES_PASSWORD=trader \
  -e POSTGRES_DB=trading \
  -p 5432:5432 postgres:16

# Backend
cd backend
pip install -r requirements.txt
uvicorn app.web.main:app --host 0.0.0.0 --port 8000

# Frontend (new terminal)
cd frontend
npm install
npm run dev
```

### First Steps

1. Open http://localhost:5173 (dev) or http://localhost (Docker)
2. Register an account (or use demo: `demo@trader.com` / `password123`)
3. Click **"Load Demo Data"** on the Dashboard to populate with sample data
4. Or import your own CSV data via **Settings > Data Management**
5. Run a **Wyckoff scan** from the Screener to detect patterns

## CSV Import Format

```csv
symbol,date,open,high,low,close,volume
AAPL,2024-12-09,242.50,245.30,241.80,244.10,45200000
```

Download free historical data from Yahoo Finance (Historical Data > Download).

## CLI Usage

The scanner also works as a standalone CLI tool:

```bash
python -m backend.app scan bars.csv --session 2026-11-27 --equities
python -m backend.app backtest bars.csv --fee-bps 5 --slippage-bps 10 --output report.json
python -m backend.app fetch-history massive AAPL 2024-01-01 2026-11-27 aapl.csv
```

## API Documentation

- **Swagger UI:** http://localhost:8000/docs
- **ReDoc:** http://localhost:8000/redoc

## Project Structure

```
setup-scanner/
├── backend/
│   ├── app/
│   │   ├── web/
│   │   │   ├── main.py          # FastAPI app, middleware, lifespan
│   │   │   ├── models.py        # SQLAlchemy ORM models
│   │   │   ├── schemas.py       # Pydantic request/response schemas
│   │   │   ├── auth.py          # JWT + bcrypt utilities
│   │   │   ├── config.py        # Settings (env vars)
│   │   │   └── routers/         # 16+ API endpoint modules
│   │   ├── scanner/             # Wyckoff detection engine
│   │   ├── backtest/            # Backtesting engine
│   │   └── alerts/              # Telegram alert system
│   ├── tests/                   # 84 unit tests
│   ├── Dockerfile
│   └── requirements.txt
├── frontend/
│   ├── src/
│   │   ├── pages/               # 20+ React page components
│   │   ├── components/          # Shared components (Layout, Toast, etc.)
│   │   └── api/                 # Axios client + TypeScript types
│   ├── Dockerfile
│   ├── package.json
│   └── vite.config.ts
├── docker-compose.yml           # Full stack: Postgres + Backend + Frontend + Nginx
├── nginx.conf                   # Reverse proxy config
├── .env.example
└── README.md
```

## License

MIT

---

Not investment advice.
