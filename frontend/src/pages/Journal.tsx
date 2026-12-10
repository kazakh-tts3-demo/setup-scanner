import { useState, useEffect, useRef, useMemo, useCallback } from "react";
import { useSearchParams } from "react-router-dom";
import {
  Plus,
  X,
  TrendingUp,
  TrendingDown,
  BarChart3,
  Trash2,
  Pencil,
  LogOut as CloseIcon,
  Download,
  ChevronDown,
  ChevronUp,
  Calculator,
  CheckSquare,
  Square,
} from "lucide-react";
import {
  createChart,
  LineSeries,
  AreaSeries,
  ColorType,
  LineStyle,
  type IChartApi,
  type Time,
} from "lightweight-charts";
import client, { getErrorMessage, downloadFile } from "../api/client";
import type { JournalTrade, AdvancedStats, PositionSize } from "../api/types";
import { useToast } from "../components/Toast";
import Pagination from "../components/Pagination";

interface TradeFormData {
  setup_id: string;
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
  setup_id: "",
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
  const [editId, setEditId] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<"all" | "open" | "closed">(
    "all"
  );
  const [submitting, setSubmitting] = useState(false);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [showCharts, setShowCharts] = useState(true);
  const { showToast } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const exitPriceRef = useRef<HTMLInputElement>(null);

  // Pagination state
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [total, setTotal] = useState(0);

  // Advanced stats
  const [advancedStats, setAdvancedStats] = useState<AdvancedStats | null>(null);
  const [showAdvanced, setShowAdvanced] = useState(false);

  // Bulk selection
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [bulkDeleting, setBulkDeleting] = useState(false);

  // Position sizing in modal
  const [modalPosSize, setModalPosSize] = useState<PositionSize | null>(null);

  // Equity curve chart refs
  const equityContainerRef = useRef<HTMLDivElement>(null);
  const equityChartRef = useRef<IChartApi | null>(null);
  const drawdownContainerRef = useRef<HTMLDivElement>(null);
  const drawdownChartRef = useRef<IChartApi | null>(null);

  // Auto-open modal when navigating from Screener/Chart with setup params
  useEffect(() => {
    const setupId = searchParams.get("setup_id");
    const symbol = searchParams.get("symbol");
    const entry = searchParams.get("entry");
    const stop = searchParams.get("stop");
    const direction = searchParams.get("direction");

    if (symbol || entry || stop) {
      setEditId(null);
      setForm({
        ...emptyForm,
        setup_id: setupId || "",
        symbol: symbol || "",
        direction: (direction as "long" | "short") || "long",
        entry_price: entry || "",
        stop_price: stop || "",
      });
      setShowModal(true);
      // Clear the URL params after opening
      setSearchParams({}, { replace: true });
    }
  }, []);

  // Fetch advanced stats
  useEffect(() => {
    if (!showAdvanced) return;
    client
      .get<AdvancedStats>("/journal/stats/advanced")
      .then(({ data }) => setAdvancedStats(data))
      .catch(() => setAdvancedStats(null));
  }, [showAdvanced, trades]);

  // Position sizing in modal
  useEffect(() => {
    const entry = parseFloat(form.entry_price);
    const stop = parseFloat(form.stop_price);
    if (!entry || !stop || entry === stop) {
      setModalPosSize(null);
      return;
    }
    client
      .get<PositionSize>("/screener/position-size", {
        params: { entry, stop },
      })
      .then(({ data }) => setModalPosSize(data))
      .catch(() => setModalPosSize(null));
  }, [form.entry_price, form.stop_price]);

  const fetchTrades = async () => {
    setLoading(true);
    try {
      const { data, headers } = await client.get<JournalTrade[]>("/journal/trades", {
        params: {
          limit: pageSize,
          offset: (page - 1) * pageSize,
        },
      });
      setTrades(data);
      const totalCount = headers["x-total-count"];
      if (totalCount) {
        setTotal(parseInt(totalCount, 10));
      }
    } catch (err) {
      showToast(getErrorMessage(err), "error");
      setTrades([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchTrades();
  }, [page, pageSize]);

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

  // Compute equity curve and drawdown data from closed trades
  const { equityData, drawdownData, maxDrawdown } = useMemo(() => {
    const closed = trades
      .filter((t) => t.status === "closed" && t.closed_at && t.pnl !== null)
      .sort(
        (a, b) =>
          new Date(a.closed_at!).getTime() - new Date(b.closed_at!).getTime()
      );

    if (closed.length === 0) {
      return { equityData: [], drawdownData: [], maxDrawdown: 0 };
    }

    let cumPnl = 0;
    let peak = 0;
    let maxDd = 0;
    const eqData: { time: string; value: number }[] = [];
    const ddData: { time: string; value: number }[] = [];

    for (const trade of closed) {
      cumPnl += trade.pnl ?? 0;
      peak = Math.max(peak, cumPnl);
      const dd = cumPnl - peak;
      maxDd = Math.min(maxDd, dd);

      const dateStr = trade.closed_at!.split("T")[0];
      eqData.push({ time: dateStr, value: cumPnl });
      ddData.push({ time: dateStr, value: dd });
    }

    return { equityData: eqData, drawdownData: ddData, maxDrawdown: maxDd };
  }, [trades]);

  // Render equity curve chart
  const renderEquityChart = useCallback(() => {
    if (!equityContainerRef.current || equityData.length === 0) return;

    // Clean up existing chart
    if (equityChartRef.current) {
      equityChartRef.current.remove();
      equityChartRef.current = null;
    }

    const chart = createChart(equityContainerRef.current, {
      layout: {
        background: { type: ColorType.Solid, color: "#0f172a" },
        textColor: "#94a3b8",
        fontFamily: "system-ui, -apple-system, sans-serif",
      },
      grid: {
        vertLines: { color: "#1e293b" },
        horzLines: { color: "#1e293b" },
      },
      rightPriceScale: {
        borderColor: "#334155",
      },
      timeScale: {
        borderColor: "#334155",
        timeVisible: false,
      },
      crosshair: {
        vertLine: { color: "#475569", width: 1, style: LineStyle.Dashed },
        horzLine: { color: "#475569", width: 1, style: LineStyle.Dashed },
      },
      autoSize: true,
    });
    equityChartRef.current = chart;

    // Determine if the final equity is positive or negative for color
    const lastValue = equityData[equityData.length - 1]?.value ?? 0;
    const lineColor = lastValue >= 0 ? "#22c55e" : "#ef4444";

    const series = chart.addSeries(LineSeries, {
      color: lineColor,
      lineWidth: 2,
      priceLineVisible: false,
      lastValueVisible: true,
      crosshairMarkerVisible: true,
    });

    // Deduplicate dates: keep the last value for each date
    const dateMap = new Map<string, number>();
    for (const pt of equityData) {
      dateMap.set(pt.time, pt.value);
    }
    const deduped = Array.from(dateMap.entries())
      .sort((a, b) => (a[0] < b[0] ? -1 : 1))
      .map(([time, value]) => ({ time: time as Time, value }));

    series.setData(deduped);

    // Add zero line
    if (deduped.length >= 2) {
      const zeroLine = chart.addSeries(LineSeries, {
        color: "#475569",
        lineWidth: 1,
        lineStyle: LineStyle.Dashed,
        priceLineVisible: false,
        lastValueVisible: false,
        crosshairMarkerVisible: false,
      });
      zeroLine.setData([
        { time: deduped[0].time, value: 0 },
        { time: deduped[deduped.length - 1].time, value: 0 },
      ]);
    }

    chart.timeScale().fitContent();
  }, [equityData]);

  // Render drawdown chart
  const renderDrawdownChart = useCallback(() => {
    if (!drawdownContainerRef.current || drawdownData.length === 0) return;

    // Clean up existing chart
    if (drawdownChartRef.current) {
      drawdownChartRef.current.remove();
      drawdownChartRef.current = null;
    }

    const chart = createChart(drawdownContainerRef.current, {
      layout: {
        background: { type: ColorType.Solid, color: "#0f172a" },
        textColor: "#94a3b8",
        fontFamily: "system-ui, -apple-system, sans-serif",
      },
      grid: {
        vertLines: { color: "#1e293b" },
        horzLines: { color: "#1e293b" },
      },
      rightPriceScale: {
        borderColor: "#334155",
      },
      timeScale: {
        borderColor: "#334155",
        timeVisible: false,
      },
      crosshair: {
        vertLine: { color: "#475569", width: 1, style: LineStyle.Dashed },
        horzLine: { color: "#475569", width: 1, style: LineStyle.Dashed },
      },
      autoSize: true,
    });
    drawdownChartRef.current = chart;

    const series = chart.addSeries(AreaSeries, {
      lineColor: "#ef4444",
      topColor: "rgba(239, 68, 68, 0.4)",
      bottomColor: "rgba(239, 68, 68, 0.05)",
      lineWidth: 2,
      priceLineVisible: false,
      lastValueVisible: true,
      crosshairMarkerVisible: true,
    });

    // Deduplicate dates: keep the most negative value for each date
    const dateMap = new Map<string, number>();
    for (const pt of drawdownData) {
      const existing = dateMap.get(pt.time);
      if (existing === undefined || pt.value < existing) {
        dateMap.set(pt.time, pt.value);
      }
    }
    const deduped = Array.from(dateMap.entries())
      .sort((a, b) => (a[0] < b[0] ? -1 : 1))
      .map(([time, value]) => ({ time: time as Time, value }));

    series.setData(deduped);
    chart.timeScale().fitContent();
  }, [drawdownData]);

  // Build charts when data changes and charts section is visible
  useEffect(() => {
    if (!showCharts) return;
    renderEquityChart();
    renderDrawdownChart();

    return () => {
      if (equityChartRef.current) {
        equityChartRef.current.remove();
        equityChartRef.current = null;
      }
      if (drawdownChartRef.current) {
        drawdownChartRef.current.remove();
        drawdownChartRef.current = null;
      }
    };
  }, [showCharts, renderEquityChart, renderDrawdownChart]);

  const openCreateModal = () => {
    setEditId(null);
    setForm(emptyForm);
    setShowModal(true);
  };

  const openEditModal = (trade: JournalTrade) => {
    setEditId(trade.id);
    setForm({
      setup_id: trade.setup_id || "",
      symbol: trade.symbol,
      direction: trade.direction,
      entry_price: String(trade.entry_price),
      exit_price: trade.exit_price !== null ? String(trade.exit_price) : "",
      stop_price: String(trade.stop_price),
      size: String(trade.size),
      fees: String(trade.fees),
      status: trade.status,
      notes: trade.notes || "",
      tags: trade.tags ? trade.tags.join(", ") : "",
    });
    setShowModal(true);
  };

  const openCloseTrade = (trade: JournalTrade) => {
    setEditId(trade.id);
    setForm({
      setup_id: trade.setup_id || "",
      symbol: trade.symbol,
      direction: trade.direction,
      entry_price: String(trade.entry_price),
      exit_price: "",
      stop_price: String(trade.stop_price),
      size: String(trade.size),
      fees: String(trade.fees),
      status: "closed",
      notes: trade.notes || "",
      tags: trade.tags ? trade.tags.join(", ") : "",
    });
    setShowModal(true);
    // Focus exit price field after modal renders
    setTimeout(() => {
      exitPriceRef.current?.focus();
    }, 100);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const body = {
        setup_id: form.setup_id || null,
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
      };

      if (editId) {
        // Update existing trade
        await client.put(`/journal/trades/${editId}`, {
          exit_price: body.exit_price,
          stop_price: body.stop_price,
          size: body.size,
          fees: body.fees,
          status: body.status,
          notes: body.notes,
          tags: body.tags,
        });
        showToast("Trade updated successfully", "success");
      } else {
        // Create new trade
        await client.post("/journal/trades", body);
        showToast("Trade saved successfully", "success");
      }

      setShowModal(false);
      setEditId(null);
      setForm(emptyForm);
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

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectAll = () => {
    if (selectedIds.size === filtered.length) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(filtered.map((t) => t.id)));
    }
  };

  const handleBulkDelete = async () => {
    if (selectedIds.size === 0) return;
    setBulkDeleting(true);
    try {
      await client.post("/journal/trades/bulk-delete", {
        ids: Array.from(selectedIds),
      });
      showToast(`Deleted ${selectedIds.size} trades`, "success");
      setSelectedIds(new Set());
      fetchTrades();
    } catch (err) {
      showToast(getErrorMessage(err), "error");
    } finally {
      setBulkDeleting(false);
    }
  };

  const handleBulkClose = async () => {
    if (selectedIds.size === 0) return;
    try {
      await client.post("/journal/trades/bulk-close", {
        ids: Array.from(selectedIds),
      });
      showToast(`Closed ${selectedIds.size} trades`, "success");
      setSelectedIds(new Set());
      fetchTrades();
    } catch (err) {
      showToast(getErrorMessage(err), "error");
    }
  };

  const closedTradeCount = trades.filter(
    (t) => t.status === "closed" && t.pnl !== null
  ).length;

  return (
    <div className="p-3 sm:p-6 h-full flex flex-col">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
        <div>
          <h2 className="text-xl font-semibold text-slate-100">
            Trade Journal
          </h2>
          <p className="text-sm text-slate-400">
            Track and analyze your trades
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 sm:gap-3">
          {selectedIds.size > 0 && (
            <>
              <span className="text-xs text-slate-400">{selectedIds.size} selected</span>
              <button
                onClick={handleBulkClose}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600/20 hover:bg-emerald-600/30 rounded-lg text-xs font-medium text-emerald-400 transition-colors"
              >
                <CloseIcon className="w-3.5 h-3.5" />
                Close
              </button>
              <button
                onClick={handleBulkDelete}
                disabled={bulkDeleting}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-red-600/20 hover:bg-red-600/30 rounded-lg text-xs font-medium text-red-400 transition-colors disabled:opacity-50"
              >
                <Trash2 className="w-3.5 h-3.5" />
                {bulkDeleting ? "Deleting..." : "Delete"}
              </button>
            </>
          )}
          <button
            onClick={() =>
              downloadFile("/export/trades?format=csv", "trades.csv")
            }
            className="flex items-center gap-2 px-3 py-2 bg-slate-700 hover:bg-slate-600 rounded-lg text-sm text-slate-300 transition-colors"
          >
            <Download className="w-4 h-4" />
            Export
          </button>
          <button
            onClick={openCreateModal}
            className="flex items-center gap-2 px-4 py-2 bg-indigo-600 hover:bg-indigo-500 rounded-lg text-sm font-medium text-white transition-colors"
          >
            <Plus className="w-4 h-4" />
            New Trade
          </button>
        </div>
      </div>

      {/* Stats Cards */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3 mb-4">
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

      {/* Advanced Stats */}
      {stats.totalTrades > 0 && (
        <div className="mb-4">
          <button
            onClick={() => setShowAdvanced((v) => !v)}
            className="flex items-center gap-2 px-3 py-1.5 bg-slate-800 hover:bg-slate-700 rounded-lg text-sm text-slate-300 border border-slate-700 transition-colors mb-3"
          >
            <Calculator className="w-4 h-4" />
            {showAdvanced ? "Hide Advanced Stats" : "Show Advanced Stats"}
          </button>
          {showAdvanced && advancedStats && (
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              <StatCard
                label="Sharpe Ratio"
                value={advancedStats.sharpe_ratio?.toFixed(2) ?? "N/A"}
                icon={<TrendingUp className="w-4 h-4" />}
                color={
                  (advancedStats.sharpe_ratio ?? 0) >= 1
                    ? "text-emerald-400"
                    : "text-yellow-400"
                }
              />
              <StatCard
                label="Max Drawdown %"
                value={
                  advancedStats.max_drawdown_pct != null
                    ? `${advancedStats.max_drawdown_pct.toFixed(1)}%`
                    : "N/A"
                }
                icon={<TrendingDown className="w-4 h-4" />}
                color="text-red-400"
              />
              <StatCard
                label="Best Trade"
                value={
                  advancedStats.best_trade != null
                    ? `$${advancedStats.best_trade.toFixed(2)}`
                    : "N/A"
                }
                icon={<TrendingUp className="w-4 h-4" />}
                color="text-emerald-400"
              />
              <StatCard
                label="Worst Trade"
                value={
                  advancedStats.worst_trade != null
                    ? `$${advancedStats.worst_trade.toFixed(2)}`
                    : "N/A"
                }
                icon={<TrendingDown className="w-4 h-4" />}
                color="text-red-400"
              />
              <StatCard
                label="Avg Win"
                value={
                  advancedStats.avg_win != null
                    ? `$${advancedStats.avg_win.toFixed(2)}`
                    : "N/A"
                }
                icon={<TrendingUp className="w-4 h-4" />}
                color="text-emerald-400"
              />
              <StatCard
                label="Avg Loss"
                value={
                  advancedStats.avg_loss != null
                    ? `$${advancedStats.avg_loss.toFixed(2)}`
                    : "N/A"
                }
                icon={<TrendingDown className="w-4 h-4" />}
                color="text-red-400"
              />
              <StatCard
                label="Win Streak"
                value={advancedStats.consecutive_wins.toString()}
                icon={<BarChart3 className="w-4 h-4" />}
                color="text-emerald-400"
              />
              <StatCard
                label="Loss Streak"
                value={advancedStats.consecutive_losses.toString()}
                icon={<BarChart3 className="w-4 h-4" />}
                color="text-red-400"
              />
            </div>
          )}
        </div>
      )}

      {/* Equity Curve & Drawdown Charts */}
      {closedTradeCount > 0 && (
        <div className="mb-4">
          <button
            onClick={() => setShowCharts((v) => !v)}
            className="flex items-center gap-2 px-3 py-1.5 bg-slate-800 hover:bg-slate-700 rounded-lg text-sm text-slate-300 border border-slate-700 transition-colors mb-3"
          >
            {showCharts ? (
              <ChevronUp className="w-4 h-4" />
            ) : (
              <ChevronDown className="w-4 h-4" />
            )}
            {showCharts ? "Hide Charts" : "Show Charts"}
          </button>

          {showCharts && (
            <div className="space-y-3">
              {/* Equity Curve */}
              <div className="bg-slate-800 rounded-lg border border-slate-700 p-3">
                <div className="flex items-center justify-between mb-2">
                  <h3 className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
                    Equity Curve (Cumulative P&L)
                  </h3>
                </div>
                <div
                  ref={equityContainerRef}
                  style={{ height: 200 }}
                  className="w-full"
                />
              </div>

              {/* Drawdown Chart */}
              <div className="bg-slate-800 rounded-lg border border-slate-700 p-3">
                <div className="flex items-center justify-between mb-2">
                  <h3 className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
                    Drawdown from Peak
                  </h3>
                  <span className="text-xs font-mono text-red-400">
                    Max: ${maxDrawdown.toFixed(2)}
                  </span>
                </div>
                <div
                  ref={drawdownContainerRef}
                  style={{ height: 150 }}
                  className="w-full"
                />
              </div>
            </div>
          )}
        </div>
      )}

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3 mb-4">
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
      <div className="flex-1 overflow-x-auto overflow-y-auto rounded-lg border border-slate-700">
        <table className="w-full text-sm">
          <thead className="bg-slate-800 sticky top-0 z-10">
            <tr>
              <th className="px-3 py-3 w-10">
                <button onClick={toggleSelectAll} className="text-slate-400 hover:text-slate-200">
                  {selectedIds.size === filtered.length && filtered.length > 0 ? (
                    <CheckSquare className="w-4 h-4 text-indigo-400" />
                  ) : (
                    <Square className="w-4 h-4" />
                  )}
                </button>
              </th>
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
                  colSpan={12}
                  className="px-4 py-12 text-center text-slate-400"
                >
                  Loading trades...
                </td>
              </tr>
            ) : filtered.length === 0 ? (
              <tr>
                <td
                  colSpan={12}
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
                  <td className="px-3 py-3 w-10">
                    <button onClick={() => toggleSelect(trade.id)} className="text-slate-400 hover:text-slate-200">
                      {selectedIds.has(trade.id) ? (
                        <CheckSquare className="w-4 h-4 text-indigo-400" />
                      ) : (
                        <Square className="w-4 h-4" />
                      )}
                    </button>
                  </td>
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
                    <div className="flex items-center gap-1">
                      {trade.status === "open" && (
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            openCloseTrade(trade);
                          }}
                          className="p-1.5 rounded hover:bg-emerald-500/20 text-slate-400 hover:text-emerald-400 transition-colors"
                          title="Close trade"
                        >
                          <CloseIcon className="w-4 h-4" />
                        </button>
                      )}
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          openEditModal(trade);
                        }}
                        className="p-1.5 rounded hover:bg-indigo-500/20 text-slate-400 hover:text-indigo-400 transition-colors"
                        title="Edit trade"
                      >
                        <Pencil className="w-4 h-4" />
                      </button>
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
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Pagination */}
      {total > 0 && (
        <Pagination
          total={total}
          page={page}
          pageSize={pageSize}
          onPageChange={setPage}
          onPageSizeChange={setPageSize}
        />
      )}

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

      {/* New / Edit Trade Modal */}
      {showModal && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50">
          <div className="bg-slate-800 rounded-lg shadow-xl border border-slate-700 w-full max-w-lg mx-4">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-700">
              <h3 className="text-lg font-semibold text-slate-100">
                {editId ? "Edit Trade" : "New Trade"}
              </h3>
              <button
                onClick={() => {
                  setShowModal(false);
                  setEditId(null);
                }}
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
                    disabled={!!editId}
                    className="w-full bg-slate-700 text-slate-200 text-sm rounded-lg px-3 py-2 border border-slate-600 focus:outline-none focus:border-indigo-500 disabled:opacity-50"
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
                    disabled={!!editId}
                    className="w-full bg-slate-700 text-slate-200 text-sm rounded-lg px-3 py-2 border border-slate-600 focus:outline-none focus:border-indigo-500 disabled:opacity-50"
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
                    disabled={!!editId}
                    className="w-full bg-slate-700 text-slate-200 text-sm rounded-lg px-3 py-2 border border-slate-600 focus:outline-none focus:border-indigo-500 disabled:opacity-50"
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
                    ref={exitPriceRef}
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

              {/* Position Size Helper */}
              {modalPosSize && (
                <div className="bg-cyan-400/5 border border-cyan-400/20 rounded-lg p-3">
                  <div className="flex items-center gap-1.5 mb-2">
                    <Calculator className="w-3.5 h-3.5 text-cyan-400" />
                    <span className="text-xs font-semibold text-cyan-400 uppercase tracking-wider">
                      Suggested Position Size
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-3 text-xs">
                    <div>
                      <span className="text-slate-400">Shares</span>
                      <p className="font-mono font-semibold text-cyan-400">
                        {modalPosSize.shares.toLocaleString()}
                      </p>
                    </div>
                    <div>
                      <span className="text-slate-400">Risk $</span>
                      <p className="font-mono font-semibold text-red-400">
                        ${modalPosSize.risk_dollars.toFixed(2)}
                      </p>
                    </div>
                    <div>
                      <span className="text-slate-400">Position Value</span>
                      <p className="font-mono font-semibold text-slate-200">
                        ${modalPosSize.position_value.toFixed(2)}
                      </p>
                    </div>
                  </div>
                  {!form.size && (
                    <button
                      type="button"
                      onClick={() => setForm({ ...form, size: String(modalPosSize.shares) })}
                      className="mt-2 text-xs text-cyan-400 hover:text-cyan-300 underline"
                    >
                      Use suggested size
                    </button>
                  )}
                </div>
              )}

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
                  onClick={() => {
                    setShowModal(false);
                    setEditId(null);
                  }}
                  className="px-4 py-2 bg-slate-700 hover:bg-slate-600 rounded-lg text-sm text-slate-300 transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 rounded-lg text-sm font-medium text-white transition-colors"
                >
                  {submitting
                    ? "Saving..."
                    : editId
                      ? "Update Trade"
                      : "Save Trade"}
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
