import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import {
  BarChart3,
  TrendingUp,
  TrendingDown,
  Upload,
  Search,
  Plus,
  Loader2,
  Database,
  Calendar,
  Target,
} from "lucide-react";
import client, { getErrorMessage } from "../api/client";
import type { DashboardSummary } from "../api/types";
import { useToast } from "../components/Toast";

export default function Dashboard() {
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const navigate = useNavigate();
  const { showToast } = useToast();

  useEffect(() => {
    const fetchSummary = async () => {
      setLoading(true);
      try {
        const { data } = await client.get<DashboardSummary>(
          "/dashboard/summary"
        );
        setSummary(data);
      } catch (err) {
        showToast(getErrorMessage(err), "error");
      } finally {
        setLoading(false);
      }
    };
    fetchSummary();
  }, []);

  if (loading) {
    return (
      <div className="p-6 h-full flex items-center justify-center">
        <div className="flex items-center gap-2 text-slate-400">
          <Loader2 className="w-5 h-5 animate-spin" />
          <span className="text-sm">Loading dashboard...</span>
        </div>
      </div>
    );
  }

  const s = summary || {
    total_setups: 0,
    setups_by_status: {},
    open_trades: 0,
    total_pnl: 0,
    win_rate: null,
    latest_bar_date: null,
    symbols_count: 0,
  };

  return (
    <div className="p-3 sm:p-6 h-full overflow-auto">
      {/* Header */}
      <div className="mb-6">
        <h2 className="text-xl font-semibold text-slate-100">Dashboard</h2>
        <p className="text-sm text-slate-400">
          Overview of your trading activity
        </p>
      </div>

      {/* Stat Cards */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3 mb-6">
        <StatCard
          label="Total Setups"
          value={s.total_setups.toString()}
          icon={<Target className="w-4 h-4" />}
        />
        <StatCard
          label="Open Trades"
          value={s.open_trades.toString()}
          icon={<BarChart3 className="w-4 h-4" />}
        />
        <StatCard
          label="Win Rate"
          value={
            s.win_rate !== null ? `${(s.win_rate * 100).toFixed(1)}%` : "-"
          }
          icon={<TrendingUp className="w-4 h-4" />}
          color={
            s.win_rate !== null && s.win_rate >= 0.5
              ? "text-emerald-400"
              : s.win_rate !== null
                ? "text-red-400"
                : "text-slate-100"
          }
        />
        <StatCard
          label="Total PnL"
          value={`${s.total_pnl >= 0 ? "+" : ""}$${s.total_pnl.toFixed(2)}`}
          icon={
            s.total_pnl >= 0 ? (
              <TrendingUp className="w-4 h-4" />
            ) : (
              <TrendingDown className="w-4 h-4" />
            )
          }
          color={s.total_pnl >= 0 ? "text-emerald-400" : "text-red-400"}
        />
        <StatCard
          label="Symbols"
          value={s.symbols_count.toString()}
          icon={<Database className="w-4 h-4" />}
        />
        <StatCard
          label="Latest Data"
          value={s.latest_bar_date || "-"}
          icon={<Calendar className="w-4 h-4" />}
        />
      </div>

      {/* Setup Status Breakdown */}
      {Object.keys(s.setups_by_status).length > 0 && (
        <div className="bg-slate-800 rounded-lg border border-slate-700 p-6 mb-6">
          <h3 className="text-sm font-semibold text-slate-300 mb-3">
            Setups by Status
          </h3>
          <div className="flex flex-wrap gap-3">
            {Object.entries(s.setups_by_status).map(([status, count]) => (
              <div
                key={status}
                className="flex items-center gap-2 bg-slate-700/50 rounded-lg px-4 py-2"
              >
                <span
                  className={`text-xs font-medium px-2 py-0.5 rounded ${
                    status === "triggered"
                      ? "text-emerald-400 bg-emerald-400/10"
                      : status === "forming"
                        ? "text-blue-400 bg-blue-400/10"
                        : status === "invalidated"
                          ? "text-red-400 bg-red-400/10"
                          : "text-slate-400 bg-slate-400/10"
                  }`}
                >
                  {status}
                </span>
                <span className="text-sm font-mono font-semibold text-slate-200">
                  {count}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Quick Actions */}
      <div className="bg-slate-800 rounded-lg border border-slate-700 p-6">
        <h3 className="text-sm font-semibold text-slate-300 mb-3">
          Quick Actions
        </h3>
        <div className="flex flex-wrap gap-3">
          <button
            onClick={() => navigate("/settings")}
            className="flex items-center gap-2 px-4 py-2.5 bg-slate-700 hover:bg-slate-600 rounded-lg text-sm text-slate-300 transition-colors"
          >
            <Upload className="w-4 h-4" />
            Import Data
          </button>
          <button
            onClick={() => navigate("/screener")}
            className="flex items-center gap-2 px-4 py-2.5 bg-slate-700 hover:bg-slate-600 rounded-lg text-sm text-slate-300 transition-colors"
          >
            <Search className="w-4 h-4" />
            Run Scan
          </button>
          <button
            onClick={() => navigate("/journal")}
            className="flex items-center gap-2 px-4 py-2.5 bg-slate-700 hover:bg-slate-600 rounded-lg text-sm text-slate-300 transition-colors"
          >
            <Plus className="w-4 h-4" />
            New Trade
          </button>
          <button
            onClick={async () => {
              try {
                setLoading(true);
                const { data } = await client.post("/seed/demo-data");
                showToast(
                  `Demo data loaded: ${data.seeded.symbols} symbols, ${data.seeded.bars} bars, ${data.seeded.setups} setups, ${data.seeded.trades} trades`,
                  "success"
                );
                const { data: fresh } = await client.get<DashboardSummary>("/dashboard/summary");
                setSummary(fresh);
              } catch (err) {
                showToast(getErrorMessage(err), "error");
              } finally {
                setLoading(false);
              }
            }}
            className="flex items-center gap-2 px-4 py-2.5 bg-amber-600 hover:bg-amber-500 rounded-lg text-sm font-medium text-white transition-colors"
          >
            <Database className="w-4 h-4" />
            Load Demo Data
          </button>
        </div>
      </div>
    </div>
  );
}

function StatCard({
  label,
  value,
  icon,
  color = "text-slate-100",
}: {
  label: string;
  value: string;
  icon: React.ReactNode;
  color?: string;
}) {
  return (
    <div className="bg-slate-800 rounded-lg border border-slate-700 p-4">
      <div className="flex items-center gap-2 text-slate-400 mb-2">
        {icon}
        <span className="text-xs font-medium uppercase tracking-wider">
          {label}
        </span>
      </div>
      <p className={`text-xl font-semibold font-mono ${color}`}>{value}</p>
    </div>
  );
}
