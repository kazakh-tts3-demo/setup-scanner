export interface SetupEvent {
  kind: string;
  date: string;
  confirmed_date: string | null;
  price: number | null;
}

export interface GradeCheck {
  name: string;
  passed: boolean | null;
  mandatory: boolean;
  value: number | null;
}

export interface Setup {
  id: string;
  symbol: string;
  direction: "long" | "short";
  status: "forming" | "triggered" | "invalidated" | "expired";
  spring_type: number | null;
  grade: string | null;
  alert_eligible: boolean;
  range_low: number;
  range_high: number;
  spring_low: number | null;
  entry: number | null;
  stop: number | null;
  tp1: number | null;
  tp2: number | null;
  trigger_date: string | null;
  rule_version: string;
  events: SetupEvent[];
  checks: GradeCheck[];
  detected_session: string;
  created_at: string;
}

export interface Bar {
  session: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface JournalTrade {
  id: string;
  user_id: string;
  setup_id: string | null;
  symbol: string;
  direction: "long" | "short";
  entry_price: number;
  exit_price: number | null;
  stop_price: number;
  size: number;
  fees: number;
  status: "open" | "closed";
  pnl: number | null;
  net_r: number | null;
  notes: string | null;
  tags: string[] | null;
  opened_at: string;
  closed_at: string | null;
}

export interface Watchlist {
  id: string;
  user_id: string;
  name: string;
  symbols: string[];
  created_at: string;
  updated_at: string;
}

export interface SectorData {
  symbol: string;
  name: string;
  strength_1m: number;
  strength_3m: number;
  strength_6m: number;
}

export interface User {
  id: string;
  email: string;
  account_size: number;
  risk_percent: number;
  role: string;
  totp_enabled?: boolean;
  created_at: string;
}

export interface BacktestResult {
  assumptions: Record<string, unknown>;
  summary: BacktestSummaryRow[];
  signals: BacktestSignal[];
  untriggered: Record<string, unknown>[];
}

export interface BacktestSummaryRow {
  dimension: string;
  value: string;
  triggered_setups: number;
  resolved_trades: number;
  tp1_before_stop_rate: number | null;
  average_net_r: number | null;
}

export interface BacktestSignal {
  setup: Record<string, unknown>;
  levels?: Record<string, unknown>;
  grade?: Record<string, unknown>;
  trade: {
    outcome: string;
    entry_date?: string | null;
    entry_fill?: number | null;
    exit_date?: string | null;
    exit_fill?: number | null;
    net_r?: number | null;
  };
  level_error?: string;
}

export interface AlertConfig {
  telegram_chat_id: string | null;
  minimum_grade: string;
  enabled: boolean;
}

export interface DashboardSummary {
  total_setups: number;
  setups_by_status: Record<string, number>;
  open_trades: number;
  total_pnl: number;
  win_rate: number | null;
  latest_bar_date: string | null;
  symbols_count: number;
}

export interface NewsItem {
  headline: string;
  source: string;
  url: string;
  published_at: string;
}

export interface EarningsEvent {
  symbol: string;
  report_date: string;
  fiscal_quarter: string | null;
  estimate: number | null;
}

export interface ReferenceMapping {
  id: string;
  symbol: string;
  benchmark: string | null;
  sector: string | null;
  earnings_applicable: boolean;
}

export interface ScheduleInfo {
  enabled: boolean;
  next_run: string | null;
  cron: string;
}

export interface AdvancedStats {
  sharpe_ratio: number | null;
  max_drawdown_pct: number | null;
  monthly_returns: Record<string, number>;
  r_distribution: Record<string, number>;
  best_trade: number | null;
  worst_trade: number | null;
  avg_win: number | null;
  avg_loss: number | null;
  consecutive_wins: number;
  consecutive_losses: number;
}

export interface PositionSize {
  shares: number;
  risk_dollars: number;
  position_value: number;
  risk_per_share: number;
}

export interface RelativeStrength {
  session: string;
  value: number;
}

export interface AnnotationData {
  id: string;
  symbol: string;
  drawing_type: string;
  points: Array<{ time: string; price: number }>;
  color: string;
  created_at: string;
}

export interface PatternGroup {
  label: string;
  total: number;
  wins: number;
  losses: number;
  win_rate: number | null;
  avg_r: number | null;
  total_pnl: number;
}

export interface PatternPerformance {
  by_grade: PatternGroup[];
  by_direction: PatternGroup[];
  by_spring_type: PatternGroup[];
}

export interface ComparisonPoint {
  session: string;
  value: number;
}

export interface ComparisonSeries {
  symbol: string;
  data: ComparisonPoint[];
}

export interface SectorExposure {
  sector: string;
  exposure: number;
  pct: number;
}

export interface PositionConcentration {
  symbol: string;
  direction: string;
  position_value: number;
  risk_dollars: number;
  pct_of_account: number;
}

export interface RiskSummary {
  total_exposure: number;
  num_open_positions: number;
  max_position_pct: number | null;
  sector_exposure: SectorExposure[];
  total_risk_dollars: number;
  risk_pct_of_account: number | null;
  daily_var: number | null;
  concentration: PositionConcentration[];
}

export interface TwoFactorSetup {
  secret: string;
  qr_code: string;
  provisioning_uri: string;
}

export interface UserSession {
  id: string;
  ip_address: string | null;
  user_agent: string | null;
  created_at: string;
  last_active: string;
  is_current: boolean;
}

export interface AuditLogEntry {
  id: string;
  user_id: string;
  action: string;
  resource_type: string;
  resource_id: string | null;
  details: Record<string, unknown> | null;
  ip_address: string | null;
  created_at: string;
}

export interface PriceAlert {
  id: string;
  symbol: string;
  condition: "above" | "below";
  target_price: number;
  triggered: boolean;
  triggered_at: string | null;
  created_at: string;
}

export interface PipelineStatus {
  last_run: string | null;
  status: string;
  symbols_fetched: number;
  setups_found: number;
}

export interface CalendarDay {
  date: string;
  trades_count: number;
  pnl: number;
  entries: number;
  exits: number;
}

export interface AttributionDimension {
  label: string;
  pnl: number;
  trades: number;
  win_rate: number | null;
}

export interface AttributionData {
  by_symbol: AttributionDimension[];
  by_direction: AttributionDimension[];
  by_grade: AttributionDimension[];
  by_month: AttributionDimension[];
  by_weekday: AttributionDimension[];
}

export interface CorrelationMatrix {
  symbols: string[];
  matrix: number[][];
}

export interface DataQualityIssue {
  symbol: string;
  issue_type: string;
  description: string;
  severity: "low" | "medium" | "high";
}

export interface DataQualityReport {
  total_symbols: number;
  total_bars: number;
  issues: DataQualityIssue[];
  score: number;
}

export interface AppNotification {
  id: number;
  title: string;
  message: string;
  category: "alert" | "setup" | "scan" | "system";
  read: boolean;
  link: string | null;
  created_at: string;
}

export interface SymbolNote {
  id: string;
  symbol: string;
  title: string;
  content: string;
  tags: string[] | null;
  updated_at: string;
  created_at: string;
}

export interface ScreenerPreset {
  id: string;
  name: string;
  filters: Record<string, string>;
  created_at: string;
}

export interface PnlGoal {
  id: string;
  period: "monthly" | "yearly";
  year: number;
  month: number | null;
  target_pnl: number;
  target_trades: number | null;
  target_win_rate: number | null;
  actual_pnl?: number;
  actual_trades?: number;
  actual_win_rate?: number;
  pnl_progress_pct?: number;
  created_at: string;
}

export interface HeatmapCell {
  symbol: string;
  sector: string | null;
  allocation_pct: number;
  pnl: number;
  pnl_pct: number;
  position_value: number;
}

export interface EconEvent {
  date: string;
  name: string;
  importance: "high" | "medium";
  description: string;
}

export interface AdminUser {
  id: string;
  email: string;
  role: string;
  is_active: boolean;
  created_at: string;
}

export interface AdminStats {
  total_users: number;
  total_setups: number;
  total_trades: number;
  total_bars: number;
}
