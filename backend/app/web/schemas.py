"""Pydantic v2 schemas for API request/response validation."""

from __future__ import annotations

import uuid
from datetime import date, datetime

from pydantic import BaseModel, ConfigDict, EmailStr, Field


# ---------------------------------------------------------------------------
# Auth
# ---------------------------------------------------------------------------

class AuthRegister(BaseModel):
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)


class AuthLogin(BaseModel):
    email: EmailStr
    password: str
    totp_code: str | None = None


class AuthToken(BaseModel):
    access_token: str
    token_type: str = "bearer"


class UserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    email: str
    account_size: float
    risk_percent: float
    role: str
    totp_enabled: bool = False
    created_at: datetime


class UserSettingsUpdate(BaseModel):
    account_size: float | None = Field(None, gt=0)
    risk_percent: float | None = Field(None, gt=0, le=100)


class PasswordChange(BaseModel):
    current_password: str
    new_password: str = Field(min_length=8, max_length=128)


# ---------------------------------------------------------------------------
# Data Import
# ---------------------------------------------------------------------------

class ImportResult(BaseModel):
    symbols_count: int
    bars_inserted: int
    bars_updated: int


# ---------------------------------------------------------------------------
# DailyBar
# ---------------------------------------------------------------------------

class BarOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    session: date
    open: float
    high: float
    low: float
    close: float
    volume: float


# ---------------------------------------------------------------------------
# SetupRecord
# ---------------------------------------------------------------------------

class SetupOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    symbol: str
    direction: str
    status: str
    spring_type: int | None = None
    grade: str | None = None
    alert_eligible: bool
    range_low: float
    range_high: float
    spring_low: float | None = None
    spring_high: float | None = None
    entry: float | None = None
    stop: float | None = None
    tp1: float | None = None
    tp2: float | None = None
    trigger_date: date | None = None
    rule_version: str
    events: dict | list | None = None
    checks: dict | list | None = None
    detected_session: date
    created_at: datetime


class ScanRequest(BaseModel):
    session: date
    symbols: list[str] | None = None
    equities_filter: bool = False
    config: ScanConfig | None = None


class ScanResult(BaseModel):
    session: date
    setups_created: int
    setups: list[SetupOut]


# ---------------------------------------------------------------------------
# JournalEntry
# ---------------------------------------------------------------------------

class JournalCreate(BaseModel):
    setup_id: uuid.UUID | None = None
    symbol: str = Field(min_length=1, max_length=32)
    direction: str = Field(pattern=r"^(long|short)$")
    entry_price: float = Field(gt=0)
    exit_price: float | None = None
    stop_price: float = Field(gt=0)
    size: float = Field(gt=0)
    fees: float = Field(ge=0, default=0.0)
    notes: str | None = None
    tags: list[str] | None = None


class JournalUpdate(BaseModel):
    exit_price: float | None = None
    stop_price: float | None = None
    size: float | None = None
    fees: float | None = None
    status: str | None = Field(default=None, pattern=r"^(open|closed)$")
    pnl: float | None = None
    net_r: float | None = None
    notes: str | None = None
    tags: list[str] | None = None


class JournalOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    user_id: uuid.UUID
    setup_id: uuid.UUID | None = None
    symbol: str
    direction: str
    entry_price: float
    exit_price: float | None = None
    stop_price: float
    size: float
    fees: float
    status: str
    pnl: float | None = None
    net_r: float | None = None
    notes: str | None = None
    tags: dict | list | None = None
    screenshots: list | None = None
    opened_at: datetime
    closed_at: datetime | None = None


class JournalStats(BaseModel):
    total_trades: int
    open_trades: int
    closed_trades: int
    win_rate: float | None = None
    avg_r: float | None = None
    expectancy: float | None = None
    profit_factor: float | None = None
    total_pnl: float
    by_grade: dict[str, dict] | None = None
    by_direction: dict[str, dict] | None = None


# ---------------------------------------------------------------------------
# Sector
# ---------------------------------------------------------------------------

class SectorStrength(BaseModel):
    symbol: str
    name: str
    strength_1m: float
    strength_3m: float
    strength_6m: float


# ---------------------------------------------------------------------------
# Watchlist
# ---------------------------------------------------------------------------

class WatchlistCreate(BaseModel):
    name: str = Field(min_length=1, max_length=128)
    symbols: list[str] = Field(default_factory=list)


class WatchlistUpdate(BaseModel):
    name: str | None = None
    symbols: list[str] | None = None


class WatchlistOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    user_id: uuid.UUID
    name: str
    symbols: dict | list | None = None
    created_at: datetime
    updated_at: datetime


# ---------------------------------------------------------------------------
# Backtest
# ---------------------------------------------------------------------------

class BacktestRequest(BaseModel):
    symbols: list[str] | None = None
    fee_bps: float = Field(default=0, ge=0)
    slippage_bps: float = Field(default=0, ge=0)


class BacktestResult(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    assumptions: dict
    summary: list[dict]
    signals: list[dict]
    untriggered: list[dict]


# ---------------------------------------------------------------------------
# Alerts
# ---------------------------------------------------------------------------

class AlertConfigOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    telegram_chat_id: str | None
    minimum_grade: str
    enabled: bool


class AlertConfigUpdate(BaseModel):
    telegram_chat_id: str | None = None
    minimum_grade: str | None = Field(None, pattern=r"^(A\+|A|B)$")
    enabled: bool | None = None


# ---------------------------------------------------------------------------
# Dashboard
# ---------------------------------------------------------------------------

class DashboardSummary(BaseModel):
    total_setups: int
    setups_by_status: dict[str, int]
    open_trades: int
    total_pnl: float
    win_rate: float | None
    latest_bar_date: date | None
    symbols_count: int


# ---------------------------------------------------------------------------
# News
# ---------------------------------------------------------------------------

class NewsItem(BaseModel):
    headline: str
    source: str
    url: str
    published_at: str


# ---------------------------------------------------------------------------
# Earnings
# ---------------------------------------------------------------------------

class EarningsEvent(BaseModel):
    symbol: str
    report_date: str
    fiscal_quarter: str | None = None
    estimate: float | None = None


# ---------------------------------------------------------------------------
# Data Fetch (Massive / CCXT)
# ---------------------------------------------------------------------------

class FetchHistoryRequest(BaseModel):
    provider: str = Field(pattern=r"^(massive|ccxt)$")
    symbol: str = Field(min_length=1)
    start: date
    end: date
    exchange: str | None = None

class FetchSessionRequest(BaseModel):
    session: date


# ---------------------------------------------------------------------------
# Reference Mappings
# ---------------------------------------------------------------------------

class ReferenceMappingOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    symbol: str
    benchmark: str | None
    sector: str | None
    earnings_applicable: bool


class ReferenceMappingUpdate(BaseModel):
    benchmark: str | None = None
    sector: str | None = None
    earnings_applicable: bool | None = None


# ---------------------------------------------------------------------------
# Schedule Info
# ---------------------------------------------------------------------------

class ScheduleInfo(BaseModel):
    enabled: bool
    next_run: str | None
    cron: str


# ---------------------------------------------------------------------------
# Position Sizing
# ---------------------------------------------------------------------------

class PositionSize(BaseModel):
    shares: int
    risk_dollars: float
    position_value: float
    risk_per_share: float


# ---------------------------------------------------------------------------
# Advanced Portfolio Stats
# ---------------------------------------------------------------------------

class AdvancedStats(BaseModel):
    sharpe_ratio: float | None
    max_drawdown_pct: float | None
    monthly_returns: dict[str, float]
    r_distribution: dict[str, int]
    best_trade: float | None
    worst_trade: float | None
    avg_win: float | None
    avg_loss: float | None
    consecutive_wins: int
    consecutive_losses: int


# ---------------------------------------------------------------------------
# Scan Config (custom detector params)
# ---------------------------------------------------------------------------

class ScanConfig(BaseModel):
    lookback: int = Field(default=120, ge=20, le=500)
    volume_factor: float = Field(default=1.5, ge=1.0, le=5.0)
    atr_multiple: float = Field(default=0.5, ge=0.1, le=3.0)


# ---------------------------------------------------------------------------
# Bulk Operations
# ---------------------------------------------------------------------------

class BulkIds(BaseModel):
    ids: list[uuid.UUID] = Field(min_length=1, max_length=100)


class BulkClose(BaseModel):
    ids: list[uuid.UUID] = Field(min_length=1, max_length=100)
    exit_price: float = Field(gt=0)


# ---------------------------------------------------------------------------
# Chart Annotations
# ---------------------------------------------------------------------------

class AnnotationCreate(BaseModel):
    drawing_type: str = Field(pattern=r"^(hline|trendline|rectangle)$")
    points: list[dict]
    color: str = Field(max_length=32)


class AnnotationOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    symbol: str
    drawing_type: str
    points: dict | list | None
    color: str
    created_at: datetime


# ---------------------------------------------------------------------------
# Relative Strength
# ---------------------------------------------------------------------------

class RelativeStrengthPoint(BaseModel):
    session: date
    value: float


# ---------------------------------------------------------------------------
# Pattern Performance
# ---------------------------------------------------------------------------

class PatternGroup(BaseModel):
    label: str
    total: int
    wins: int
    losses: int
    win_rate: float | None
    avg_r: float | None
    total_pnl: float


class PatternPerformance(BaseModel):
    by_grade: list[PatternGroup]
    by_direction: list[PatternGroup]
    by_spring_type: list[PatternGroup]


# ---------------------------------------------------------------------------
# Symbol Comparison
# ---------------------------------------------------------------------------

class ComparisonPoint(BaseModel):
    session: date
    value: float


class ComparisonSeries(BaseModel):
    symbol: str
    data: list[ComparisonPoint]


# ---------------------------------------------------------------------------
# Risk Management
# ---------------------------------------------------------------------------

class SectorExposure(BaseModel):
    sector: str
    exposure: float
    pct: float


class PositionConcentration(BaseModel):
    symbol: str
    direction: str
    position_value: float
    risk_dollars: float
    pct_of_account: float


class RiskSummary(BaseModel):
    total_exposure: float
    num_open_positions: int
    max_position_pct: float | None
    sector_exposure: list[SectorExposure]
    total_risk_dollars: float
    risk_pct_of_account: float | None
    daily_var: float | None
    concentration: list[PositionConcentration]


# ---------------------------------------------------------------------------
# Two-Factor Authentication
# ---------------------------------------------------------------------------

class TwoFactorSetupOut(BaseModel):
    secret: str
    qr_code: str
    provisioning_uri: str


class TwoFactorVerify(BaseModel):
    code: str = Field(min_length=6, max_length=6)


# ---------------------------------------------------------------------------
# Session Management
# ---------------------------------------------------------------------------

class SessionOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    ip_address: str | None
    user_agent: str | None
    created_at: datetime
    last_active: datetime
    is_current: bool = False


# ---------------------------------------------------------------------------
# Audit Log
# ---------------------------------------------------------------------------

class AuditLogOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    user_id: uuid.UUID
    action: str
    resource_type: str
    resource_id: str | None
    details: dict | None
    ip_address: str | None
    created_at: datetime


# ---------------------------------------------------------------------------
# Price Alerts
# ---------------------------------------------------------------------------

class PriceAlertCreate(BaseModel):
    symbol: str = Field(min_length=1, max_length=32)
    condition: str = Field(pattern=r"^(above|below)$")
    target_price: float = Field(gt=0)


class PriceAlertOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    symbol: str
    condition: str
    target_price: float
    triggered: bool
    triggered_at: datetime | None
    created_at: datetime


# ---------------------------------------------------------------------------
# Pipeline
# ---------------------------------------------------------------------------

class PipelineRunRequest(BaseModel):
    symbols: list[str] | None = None
    session: date | None = None


class PipelineStatus(BaseModel):
    last_run: str | None
    status: str
    symbols_fetched: int
    setups_found: int


# ---------------------------------------------------------------------------
# Calendar
# ---------------------------------------------------------------------------

class CalendarDay(BaseModel):
    date: date
    trades_count: int
    pnl: float
    entries: int
    exits: int


# ---------------------------------------------------------------------------
# Attribution
# ---------------------------------------------------------------------------

class AttributionDimension(BaseModel):
    label: str
    pnl: float
    trades: int
    win_rate: float | None


class AttributionData(BaseModel):
    by_symbol: list[AttributionDimension]
    by_direction: list[AttributionDimension]
    by_grade: list[AttributionDimension]
    by_month: list[AttributionDimension]
    by_weekday: list[AttributionDimension]


# ---------------------------------------------------------------------------
# Correlation Matrix
# ---------------------------------------------------------------------------

class CorrelationMatrix(BaseModel):
    symbols: list[str]
    matrix: list[list[float]]


# ---------------------------------------------------------------------------
# Data Quality
# ---------------------------------------------------------------------------

class DataQualityIssue(BaseModel):
    symbol: str
    issue_type: str
    description: str
    severity: str


class DataQualityReport(BaseModel):
    total_symbols: int
    total_bars: int
    issues: list[DataQualityIssue]
    score: float


# ---------------------------------------------------------------------------
# Notifications
# ---------------------------------------------------------------------------

class NotificationOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    title: str
    message: str
    category: str
    read: bool
    link: str | None
    created_at: datetime


# ---------------------------------------------------------------------------
# Symbol Notes
# ---------------------------------------------------------------------------

class NoteUpsert(BaseModel):
    title: str = Field(max_length=256)
    content: str
    tags: list[str] | None = None


class NoteOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    symbol: str
    title: str
    content: str
    tags: list[str] | None
    updated_at: datetime
    created_at: datetime


# ---------------------------------------------------------------------------
# Screener Presets
# ---------------------------------------------------------------------------

class PresetCreate(BaseModel):
    name: str = Field(max_length=64)
    filters: dict


class PresetOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    name: str
    filters: dict
    created_at: datetime


# ---------------------------------------------------------------------------
# Trade Screenshots
# ---------------------------------------------------------------------------

class ScreenshotUpload(BaseModel):
    image: str
    caption: str | None = None


# ---------------------------------------------------------------------------
# P&L Goals
# ---------------------------------------------------------------------------

class GoalCreate(BaseModel):
    period: str = Field(pattern=r"^(monthly|yearly)$")
    year: int = Field(ge=2000, le=2100)
    month: int | None = Field(None, ge=1, le=12)
    target_pnl: float
    target_trades: int | None = None
    target_win_rate: float | None = Field(None, ge=0, le=100)


class GoalOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    period: str
    year: int
    month: int | None
    target_pnl: float
    target_trades: int | None
    target_win_rate: float | None
    created_at: datetime


class GoalProgress(GoalOut):
    actual_pnl: float
    actual_trades: int
    actual_win_rate: float | None
    pnl_progress_pct: float | None


# ---------------------------------------------------------------------------
# Portfolio Heatmap
# ---------------------------------------------------------------------------

class HeatmapCell(BaseModel):
    symbol: str
    sector: str | None
    allocation_pct: float
    pnl: float
    pnl_pct: float
    position_value: float


class HeatmapData(BaseModel):
    cells: list[HeatmapCell]
    total_value: float


# ---------------------------------------------------------------------------
# Economic Calendar
# ---------------------------------------------------------------------------

class EconEvent(BaseModel):
    date: str
    name: str
    importance: str
    description: str


class EconCalendarResponse(BaseModel):
    events: list[EconEvent]


# ---------------------------------------------------------------------------
# Admin
# ---------------------------------------------------------------------------

class AdminUserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    email: str
    role: str
    is_active: bool
    account_size: float
    created_at: datetime


class RoleUpdate(BaseModel):
    role: str = Field(pattern=r"^(user|admin)$")


class ActiveUpdate(BaseModel):
    is_active: bool


class SystemStats(BaseModel):
    total_users: int
    total_setups: int
    total_trades: int
    total_bars: int
