import { useState, useEffect } from "react";
import { Target, Plus, TrendingUp, BarChart3, X } from "lucide-react";
import client, { getErrorMessage } from "../api/client";
import type { PnlGoal } from "../api/types";
import { useToast } from "../components/Toast";

function ProgressBar({ value, color }: { value: number; color: string }) {
  const clamped = Math.max(0, Math.min(100, value));
  return (
    <div className="w-full bg-slate-700 rounded-full h-2.5">
      <div
        className={`h-2.5 rounded-full transition-all ${color}`}
        style={{ width: `${clamped}%` }}
      />
    </div>
  );
}

function getProgressColor(pct: number): string {
  if (pct >= 80) return "bg-emerald-500";
  if (pct >= 40) return "bg-yellow-500";
  return "bg-red-500";
}

const months = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];

export default function Goals() {
  const [goals, setGoals] = useState<PnlGoal[]>([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [period, setPeriod] = useState<"monthly" | "yearly">("monthly");
  const [targetPnl, setTargetPnl] = useState("");
  const [targetTrades, setTargetTrades] = useState("");
  const [targetWinRate, setTargetWinRate] = useState("");
  const [year, setYear] = useState(new Date().getFullYear());
  const [month, setMonth] = useState(new Date().getMonth() + 1);
  const { showToast } = useToast();

  const fetchGoals = async () => {
    try {
      const { data } = await client.get<PnlGoal[]>("/goals/progress");
      setGoals(data);
    } catch {
      setGoals([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchGoals();
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await client.post("/goals", {
        period,
        year,
        month: period === "monthly" ? month : null,
        target_pnl: parseFloat(targetPnl),
        target_trades: targetTrades ? parseInt(targetTrades, 10) : null,
        target_win_rate: targetWinRate ? parseFloat(targetWinRate) : null,
      });
      showToast("Goal created", "success");
      setShowModal(false);
      setTargetPnl("");
      setTargetTrades("");
      setTargetWinRate("");
      fetchGoals();
    } catch (err) {
      showToast(getErrorMessage(err), "error");
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await client.delete(`/goals/${id}`);
      showToast("Goal deleted", "success");
      fetchGoals();
    } catch (err) {
      showToast(getErrorMessage(err), "error");
    }
  };

  const monthlyGoals = goals.filter((g) => g.period === "monthly");
  const yearlyGoals = goals.filter((g) => g.period === "yearly");

  return (
    <div className="p-3 sm:p-6 h-full overflow-y-auto">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h2 className="text-xl font-semibold text-slate-100">P&L Goals</h2>
          <p className="text-sm text-slate-400">Track your trading targets</p>
        </div>
        <button
          onClick={() => setShowModal(true)}
          className="flex items-center gap-2 px-4 py-2 bg-indigo-600 hover:bg-indigo-500 rounded-lg text-sm font-medium text-white transition-colors"
        >
          <Plus className="w-4 h-4" />
          Set Goal
        </button>
      </div>

      {loading ? (
        <p className="text-slate-400">Loading...</p>
      ) : goals.length === 0 ? (
        <div className="text-center py-16 text-slate-500">
          <Target className="w-12 h-12 mx-auto mb-3 opacity-30" />
          <p>No goals set. Click "Set Goal" to get started.</p>
        </div>
      ) : (
        <div className="space-y-6">
          {yearlyGoals.length > 0 && (
            <div>
              <h3 className="text-sm font-semibold text-slate-400 uppercase tracking-wider mb-3">
                Yearly Goals
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {yearlyGoals.map((g) => (
                  <GoalCard key={g.id} goal={g} onDelete={handleDelete} />
                ))}
              </div>
            </div>
          )}
          {monthlyGoals.length > 0 && (
            <div>
              <h3 className="text-sm font-semibold text-slate-400 uppercase tracking-wider mb-3">
                Monthly Goals
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {monthlyGoals.map((g) => (
                  <GoalCard key={g.id} goal={g} onDelete={handleDelete} />
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Set Goal Modal */}
      {showModal && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50">
          <div className="bg-slate-800 rounded-lg shadow-xl border border-slate-700 w-full max-w-md mx-4">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-700">
              <h3 className="text-lg font-semibold text-slate-100">Set Goal</h3>
              <button
                onClick={() => setShowModal(false)}
                className="p-1 rounded hover:bg-slate-700 text-slate-400"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleCreate} className="p-6 space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-400 mb-1">
                    Period
                  </label>
                  <select
                    value={period}
                    onChange={(e) =>
                      setPeriod(e.target.value as "monthly" | "yearly")
                    }
                    className="w-full bg-slate-700 text-slate-200 text-sm rounded-lg px-3 py-2 border border-slate-600 focus:outline-none focus:border-indigo-500"
                  >
                    <option value="monthly">Monthly</option>
                    <option value="yearly">Yearly</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-400 mb-1">
                    Year
                  </label>
                  <input
                    type="number"
                    value={year}
                    onChange={(e) => setYear(parseInt(e.target.value, 10))}
                    className="w-full bg-slate-700 text-slate-200 text-sm rounded-lg px-3 py-2 border border-slate-600 focus:outline-none focus:border-indigo-500"
                  />
                </div>
              </div>
              {period === "monthly" && (
                <div>
                  <label className="block text-xs font-medium text-slate-400 mb-1">
                    Month
                  </label>
                  <select
                    value={month}
                    onChange={(e) => setMonth(parseInt(e.target.value, 10))}
                    className="w-full bg-slate-700 text-slate-200 text-sm rounded-lg px-3 py-2 border border-slate-600 focus:outline-none focus:border-indigo-500"
                  >
                    {months.map((m, i) => (
                      <option key={i} value={i + 1}>
                        {m}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1">
                  Target P&L ($)
                </label>
                <input
                  type="number"
                  step="any"
                  required
                  value={targetPnl}
                  onChange={(e) => setTargetPnl(e.target.value)}
                  className="w-full bg-slate-700 text-slate-200 text-sm rounded-lg px-3 py-2 border border-slate-600 focus:outline-none focus:border-indigo-500"
                  placeholder="5000"
                />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-400 mb-1">
                    Target Trades
                  </label>
                  <input
                    type="number"
                    value={targetTrades}
                    onChange={(e) => setTargetTrades(e.target.value)}
                    className="w-full bg-slate-700 text-slate-200 text-sm rounded-lg px-3 py-2 border border-slate-600 focus:outline-none focus:border-indigo-500"
                    placeholder="20"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-400 mb-1">
                    Target Win Rate (%)
                  </label>
                  <input
                    type="number"
                    step="any"
                    value={targetWinRate}
                    onChange={(e) => setTargetWinRate(e.target.value)}
                    className="w-full bg-slate-700 text-slate-200 text-sm rounded-lg px-3 py-2 border border-slate-600 focus:outline-none focus:border-indigo-500"
                    placeholder="55"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-4 py-2 bg-slate-700 hover:bg-slate-600 rounded-lg text-sm text-slate-300 transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 rounded-lg text-sm font-medium text-white transition-colors"
                >
                  Create Goal
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

function GoalCard({
  goal,
  onDelete,
}: {
  goal: PnlGoal;
  onDelete: (id: string) => void;
}) {
  const pnlPct = goal.pnl_progress_pct ?? 0;
  const tradesPct =
    goal.target_trades && goal.actual_trades
      ? (goal.actual_trades / goal.target_trades) * 100
      : null;
  const label =
    goal.period === "yearly"
      ? `${goal.year}`
      : `${months[(goal.month ?? 1) - 1]} ${goal.year}`;

  return (
    <div className="bg-slate-800 rounded-lg border border-slate-700 p-4">
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-2">
          <Target className="w-4 h-4 text-indigo-400" />
          <span className="text-sm font-semibold text-slate-100">{label}</span>
          <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-700 text-slate-400 uppercase">
            {goal.period}
          </span>
        </div>
        <button
          onClick={() => onDelete(goal.id)}
          className="p-1 rounded hover:bg-red-500/20 text-slate-500 hover:text-red-400 transition-colors"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* P&L Progress */}
      <div className="mb-3">
        <div className="flex justify-between text-xs mb-1">
          <span className="text-slate-400">P&L</span>
          <span className="font-mono text-slate-200">
            ${(goal.actual_pnl ?? 0).toFixed(0)} / ${goal.target_pnl.toFixed(0)}
          </span>
        </div>
        <ProgressBar value={pnlPct} color={getProgressColor(pnlPct)} />
        <p className="text-[10px] text-slate-500 mt-0.5">{pnlPct.toFixed(0)}%</p>
      </div>

      {/* Trades Progress */}
      {goal.target_trades && (
        <div className="mb-3">
          <div className="flex justify-between text-xs mb-1">
            <span className="text-slate-400 flex items-center gap-1">
              <BarChart3 className="w-3 h-3" />
              Trades
            </span>
            <span className="font-mono text-slate-200">
              {goal.actual_trades ?? 0} / {goal.target_trades}
            </span>
          </div>
          <ProgressBar
            value={tradesPct ?? 0}
            color={getProgressColor(tradesPct ?? 0)}
          />
        </div>
      )}

      {/* Win Rate */}
      {goal.target_win_rate && (
        <div>
          <div className="flex justify-between text-xs mb-1">
            <span className="text-slate-400 flex items-center gap-1">
              <TrendingUp className="w-3 h-3" />
              Win Rate
            </span>
            <span className="font-mono text-slate-200">
              {(goal.actual_win_rate ?? 0).toFixed(1)}% / {goal.target_win_rate}%
            </span>
          </div>
          <ProgressBar
            value={
              goal.actual_win_rate
                ? (goal.actual_win_rate / goal.target_win_rate) * 100
                : 0
            }
            color={getProgressColor(
              goal.actual_win_rate
                ? (goal.actual_win_rate / goal.target_win_rate) * 100
                : 0
            )}
          />
        </div>
      )}
    </div>
  );
}
