import { useState, useEffect, useMemo } from "react";
import { Plus, X, TrendingUp, TrendingDown, BarChart3, Trash2 } from "lucide-react";
import client, { getErrorMessage } from "../api/client";
import type { JournalTrade } from "../api/types";
import { useToast } from "../components/Toast";

interface TradeFormData {
  symbol: string;
  direction: "long" | "short";
  entry_price: string;
  exit_price: string;
  stop_price: string;
  size: string;
  fees: string;
  status: "open" | "closed";
  notes: string;
  tags: string;
}

const emptyForm: TradeFormData = {
  symbol: "",
  direction: "long",
  entry_price: "",
  exit_price: "",
  stop_price: "",
  size: "",
  fees: "0",
  status: "open",
  notes: "",
  tags: "",
};

export default function Journal() {
  const [trades, setTrades] = useState<JournalTrade[]>([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [form, setForm] = useState<TradeFormData>(emptyForm);
  const [statusFilter, setStatusFilter] = useState<"all" | "open" | "closed">(
    "all"
  );
  const [submitting, setSubmitting] = useState(false);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const { showToast } = useToast();

  const fetchTrades = async () => {
    setLoading(true);
    try {
      const { data } = await client.get<JournalTrade[]>("/journal/trades");
      setTrades(data);
    } catch (err) {
      showToast(getErrorMessage(err), "error");
      setTrades([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchTrades();
  }, []);

  const filtered = useMemo(() => {
    if (statusFilter === "all") return trades;
    return trades.filter((t) => t.status === statusFilter);
  }, [trades, statusFilter]);

  // Stats
  const stats = useMemo(() => {
    const closed = trades.filter((t) => t.status === "closed");
    const wins = closed.filter((t) => (t.pnl ?? 0) > 0);
    const losses = closed.filter((t) => (t.pnl ?? 0) < 0);

    const totalTrades = closed.length;
    const winRate = totalTrades > 0 ? (wins.length / totalTrades) * 100 : 0;
    const avgR =
      totalTrades > 0
        ? closed.reduce((acc, t) => acc + (t.net_r ?? 0), 0) / totalTrades
        : 0;
    const totalWins = wins.reduce((acc, t) => acc + (t.pnl ?? 0), 0);
    const totalLosses = Math.abs(
      losses.reduce((acc, t) => acc + (t.pnl ?? 0), 0)
    );
    const profitFactor = totalLosses > 0 ? totalWins / totalLosses : totalWins > 0 ? Infinity : 0;
    const expectancy =
      totalTrades > 0
        ? closed.reduce((acc, t) => acc + (t.pnl ?? 0), 0) / totalTrades
        : 0;

    return { totalTrades, winRate, avgR, profitFactor, expectancy };
  }, [trades]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await client.post("/journal/trades", {
        symbol: form.symbol.toUpperCase(),
        direction: form.direction,
        entry_price: parseFloat(form.entry_price),
        exit_price: form.exit_price ? parseFloat(form.exit_price) : null,
        stop_price: parseFloat(form.stop_price),
        size: parseFloat(form.size),
        fees: parseFloat(form.fees || "0"),
        status: form.status,
        notes: form.notes,
        tags: form.tags
          .split(",")
          .map((t) => t.trim())
          .filter(Boolean),
      });
      setShowModal(false);
      setForm(emptyForm);
      showToast("Trade saved successfully", "success");
      fetchTrades();
    } catch (err) {
      showToast(getErrorMessage(err), "error");
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteId) return;
    setDeleting(true);
    try {
      await client.delete(`/journal/trades/${deleteId}`);
      setDeleteId(null);
      showToast("Trade deleted successfully", "success");
      fetchTrades();
    } catch (err) {
      showToast(getErrorMessage(err), "error");
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="p-6 h-full flex flex-col">
      {/* Header */}
      <div className="flex items-center justify-between mb-4">
        <div>
          <h2 className="text-xl font-semibold text-slate-100">
            Trade Journal
          </h2>
          <p className="text-sm text-slate-400">
            Track and analyze your trades
          </p>
        </div>
        <button
          onClick={() => setShowModal(true)}
          className="flex items-center gap-2 px-4 py-2 bg-indigo-600 hover:bg-indigo-500 rounded-lg text-sm font-medium text-white transition-colors"
        >
          <Plus className="w-4 h-4" />
          New Trade
        </button>
      </div>

      {/* Stats Cards */}
      <div className="grid grid-cols-5 gap-3 mb-4">
        <StatCard
          label="Total Trades"
          value={stats.totalTrades.toString()}
          icon={<BarChart3 className="w-4 h-4" />}
        />
        <StatCard
          label="Win Rate"
          value={`${stats.winRate.toFixed(1)}%`}
          icon={<TrendingUp className="w-4 h-4" />}
          color={stats.winRate >= 50 ? "text-emerald-400" : "text-red-400"}
        />
        <StatCard
          label="Avg R"
          value={stats.avgR.toFixed(2)}
          icon={<TrendingUp className="w-4 h-4" />}
          color={stats.avgR >= 0 ? "text-emerald-400" : "text-red-400"}
        />
        <StatCard
          label="Expectancy"
          value={`$${stats.expectancy.toFixed(2)}`}
          icon={
            stats.expectancy >= 0 ? (
              <TrendingUp className="w-4 h-4" />
            ) : (
              <TrendingDown className="w-4 h-4" />
            )
          }
          color={stats.expectancy >= 0 ? "text-emerald-400" : "text-red-400"}
        />
        <StatCard
          label="Profit Factor"
          value={
            stats.profitFactor === Infinity
              ? "inf"
              : stats.profitFactor.toFixed(2)
          }
          icon={<BarChart3 className="w-4 h-4" />}
          color={stats.profitFactor >= 1 ? "text-emerald-400" : "text-red-400"}
        />
      </div>

      {/* Filters */}
      <div className="flex items-center gap-3 mb-4">
        <select
          value={statusFilter}
          onChange={(e) =>
            setStatusFilter(e.target.value as "all" | "open" | "closed")
          }
          className="bg-slate-800 text-slate-200 text-sm rounded-lg px-3 py-1.5 border border-slate-700 focus:outline-none focus:border-indigo-500"
        >
          <option value="all">All Trades</option>
          <option value="open">Open</option>
          <option value="closed">Closed</option>
        </select>
        <span className="text-sm text-slate-400">
          {filtered.length} trade{filtered.length !== 1 ? "s" : ""}
        </span>
      </div>

      {/* Table */}
      <div className="flex-1 overflow-auto rounded-lg border border-slate-700">
        <table className="w-full text-sm">
          <thead className="bg-slate-800 sticky top-0 z-10">
            <tr>
              {[
                "Symbol",
                "Dir",
                "Entry",
                "Exit",
                "Stop",
                "Size",
                "P&L",
                "Net R",
                "Status",
                "Date",
                "Actions",
              ].map((h) => (
                <th
                  key={h}
                  className="px-4 py-3 text-left text-xs font-medium text-slate-400 uppercase tracking-wider"
                >
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-700/50">
            {loading ? (
              <tr>
                <td
                  colSpan={11}
                  className="px-4 py-12 text-center text-slate-400"
                >
                  Loading trades...
                </td>
              </tr>
            ) : filtered.length === 0 ? (
              <tr>
                <td
                  colSpan={11}
                  className="px-4 py-12 text-center text-slate-500"
                >
                  No trades recorded yet. Click "New Trade" to get started.
                </td>
              </tr>
            ) : (
              filtered.map((trade, idx) => (
                <tr
                  key={trade.id}
                  className={`transition-colors hover:bg-slate-700/50 ${
                    idx % 2 === 0 ? "bg-slate-800/50" : "bg-slate-800/30"
                  }`}
                >
                  <td className="px-4 py-3 font-mono font-semibold text-slate-100">
                    {trade.symbol}
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={`text-xs font-medium px-2 py-0.5 rounded ${
                        trade.direction === "long"
                          ? "text-emerald-400 bg-emerald-400/10"
                          : "text-red-400 bg-red-400/10"
                      }`}
                    >
                      {trade.direction.toUpperCase()}
                    </span>
                  </td>
                  <td className="px-4 py-3 font-mono text-slate-200">
                    {trade.entry_price.toFixed(2)}
                  </td>
                  <td className="px-4 py-3 font-mono text-slate-200">
                    {trade.exit_price?.toFixed(2) ?? "-"}
                  </td>
                  <td className="px-4 py-3 font-mono text-red-400">
                    {trade.stop_price.toFixed(2)}
                  </td>
                  <td className="px-4 py-3 font-mono text-slate-300">
                    {trade.size}
                  </td>
                  <td
                    className={`px-4 py-3 font-mono font-medium ${
                      (trade.pnl ?? 0) >= 0
                        ? "text-emerald-400"
                        : "text-red-400"
                    }`}
                  >
                    {trade.pnl !== null
                      ? `${trade.pnl >= 0 ? "+" : ""}$${trade.pnl.toFixed(2)}`
                      : "-"}
                  </td>
                  <td
                    className={`px-4 py-3 font-mono font-medium ${
                      (trade.net_r ?? 0) >= 0
                        ? "text-emerald-400"
                        : "text-red-400"
                    }`}
                  >
                    {trade.net_r !== null
                      ? `${trade.net_r >= 0 ? "+" : ""}${trade.net_r.toFixed(2)}R`
                      : "-"}
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={`text-xs font-medium px-2 py-0.5 rounded ${
                        trade.status === "open"
                          ? "text-blue-400 bg-blue-400/10"
                          : "text-slate-400 bg-slate-400/10"
                      }`}
                    >
                      {trade.status}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-400">
                    {new Date(trade.opened_at).toLocaleDateString()}
                  </td>
                  <td className="px-4 py-3">
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        setDeleteId(trade.id);
                      }}
                      className="p-1.5 rounded hover:bg-red-500/20 text-slate-400 hover:text-red-400 transition-colors"
                      title="Delete trade"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Delete Confirmation Dialog */}
      {deleteId && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50">
          <div className="bg-slate-800 rounded-lg shadow-xl border border-slate-700 w-full max-w-sm mx-4 p-6">
            <h3 className="text-lg font-semibold text-slate-100 mb-2">
              Delete Trade
            </h3>
            <p className="text-sm text-slate-400 mb-6">
              Are you sure you want to delete this trade? This action cannot
              be undone.
            </p>
            <div className="flex justify-end gap-3">
              <button
                onClick={() => setDeleteId(null)}
                className="px-4 py-2 bg-slate-700 hover:bg-slate-600 rounded-lg text-sm text-slate-300 transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={handleDelete}
                disabled={deleting}
                className="px-4 py-2 bg-red-600 hover:bg-red-500 disabled:opacity-50 rounded-lg text-sm font-medium text-white transition-colors"
              >
                {deleting ? "Deleting..." : "Delete"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* New Trade Modal */}
      {showModal && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50">
          <div className="bg-slate-800 rounded-lg shadow-xl border border-slate-700 w-full max-w-lg mx-4">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-700">
              <h3 className="text-lg font-semibold text-slate-100">
                New Trade
              </h3>
              <button
                onClick={() => setShowModal(false)}
                className="p-1 rounded hover:bg-slate-700 text-slate-400"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-6 space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-400 mb-1">
                    Symbol
                  </label>
                  <input
                    type="text"
                    required
                    value={form.symbol}
                    onChange={(e) =>
                      setForm({ ...form, symbol: e.target.value })
                    }
                    className="w-full bg-slate-700 text-slate-200 text-sm rounded-lg px-3 py-2 border border-slate-600 focus:outline-none focus:border-indigo-500"
                    placeholder="AAPL"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-400 mb-1">
                    Direction
                  </label>
                  <select
                    value={form.direction}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        direction: e.target.value as "long" | "short",
                      })
                    }
                    className="w-full bg-slate-700 text-slate-200 text-sm rounded-lg px-3 py-2 border border-slate-600 focus:outline-none focus:border-indigo-500"
                  >
                    <option value="long">Long</option>
                    <option value="short">Short</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-400 mb-1">
                    Entry Price
                  </label>
                  <input
                    type="number"
                    step="any"
                    required
                    value={form.entry_price}
                    onChange={(e) =>
                      setForm({ ...form, entry_price: e.target.value })
                    }
                    className="w-full bg-slate-700 text-slate-200 text-sm rounded-lg px-3 py-2 border border-slate-600 focus:outline-none focus:border-indigo-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-400 mb-1">
                    Stop Price
                  </label>
                  <input
                    type="number"
                    step="any"
                    required
                    value={form.stop_price}
                    onChange={(e) =>
                      setForm({ ...form, stop_price: e.target.value })
                    }
                    className="w-full bg-slate-700 text-slate-200 text-sm rounded-lg px-3 py-2 border border-slate-600 focus:outline-none focus:border-indigo-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-400 mb-1">
                    Exit Price
                  </label>
                  <input
                    type="number"
                    step="any"
                    value={form.exit_price}
                    onChange={(e) =>
                      setForm({ ...form, exit_price: e.target.value })
                    }
                    className="w-full bg-slate-700 text-slate-200 text-sm rounded-lg px-3 py-2 border border-slate-600 focus:outline-none focus:border-indigo-500"
                    placeholder="Optional"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-400 mb-1">
                    Position Size
                  </label>
                  <input
                    type="number"
                    step="any"
                    required
                    value={form.size}
                    onChange={(e) =>
                      setForm({ ...form, size: e.target.value })
                    }
                    className="w-full bg-slate-700 text-slate-200 text-sm rounded-lg px-3 py-2 border border-slate-600 focus:outline-none focus:border-indigo-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-400 mb-1">
                    Fees
                  </label>
                  <input
                    type="number"
                    step="any"
                    value={form.fees}
                    onChange={(e) =>
                      setForm({ ...form, fees: e.target.value })
                    }
                    className="w-full bg-slate-700 text-slate-200 text-sm rounded-lg px-3 py-2 border border-slate-600 focus:outline-none focus:border-indigo-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-400 mb-1">
                    Status
                  </label>
                  <select
                    value={form.status}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        status: e.target.value as "open" | "closed",
                      })
                    }
                    className="w-full bg-slate-700 text-slate-200 text-sm rounded-lg px-3 py-2 border border-slate-600 focus:outline-none focus:border-indigo-500"
                  >
                    <option value="open">Open</option>
                    <option value="closed">Closed</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1">
                  Tags (comma-separated)
                </label>
                <input
                  type="text"
                  value={form.tags}
                  onChange={(e) => setForm({ ...form, tags: e.target.value })}
                  className="w-full bg-slate-700 text-slate-200 text-sm rounded-lg px-3 py-2 border border-slate-600 focus:outline-none focus:border-indigo-500"
                  placeholder="wyckoff, spring, A+"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1">
                  Notes
                </label>
                <textarea
                  value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                  rows={3}
                  className="w-full bg-slate-700 text-slate-200 text-sm rounded-lg px-3 py-2 border border-slate-600 focus:outline-none focus:border-indigo-500 resize-none"
                  placeholder="Trade rationale, observations..."
                />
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
                  disabled={submitting}
                  className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 rounded-lg text-sm font-medium text-white transition-colors"
                >
                  {submitting ? "Saving..." : "Save Trade"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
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
