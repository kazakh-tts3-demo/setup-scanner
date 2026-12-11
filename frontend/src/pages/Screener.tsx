import { useState, useEffect, useMemo } from "react";
import { useNavigate } from "react-router-dom";
import {
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  Filter,
  RefreshCw,
  Zap,
  Download,
  Trash2,
  Archive,
  CheckSquare,
  Square,
  Save,
  X,
  ChevronDown,
} from "lucide-react";
import client, { getErrorMessage, downloadFile } from "../api/client";
import type { Setup, Watchlist, ScreenerPreset } from "../api/types";
import { useToast } from "../components/Toast";
import { useWebSocket } from "../hooks/useWebSocket";
import Pagination from "../components/Pagination";

type SortKey =
  | "symbol"
  | "direction"
  | "status"
  | "grade"
  | "spring_type"
  | "entry"
  | "stop"
  | "tp1"
  | "tp2"
  | "rr"
  | "trigger_date";

type SortDir = "asc" | "desc";

const gradeColors: Record<string, string> = {
  "A+": "text-emerald-400 bg-emerald-400/10",
  A: "text-blue-400 bg-blue-400/10",
  B: "text-yellow-400 bg-yellow-400/10",
};

const statusColors: Record<string, string> = {
  triggered: "text-emerald-400 bg-emerald-400/10",
  forming: "text-blue-400 bg-blue-400/10",
  invalidated: "text-red-400 bg-red-400/10",
  expired: "text-slate-400 bg-slate-400/10",
};

function computeRR(setup: Setup): number | null {
  if (!setup.entry || !setup.stop || !setup.tp1) return null;
  const risk = Math.abs(setup.entry - setup.stop);
  if (risk === 0) return null;
  const reward = Math.abs(setup.tp1 - setup.entry);
  return Math.round((reward / risk) * 100) / 100;
}

function formatPrice(val: number | null): string {
  if (val === null || val === undefined) return "-";
  return val >= 1 ? val.toFixed(2) : val.toFixed(4);
}

export default function Screener() {
  const [setups, setSetups] = useState<Setup[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [gradeFilter, setGradeFilter] = useState<string>("all");
  const [watchlistFilter, setWatchlistFilter] = useState<string>("all");
  const [watchlists, setWatchlists] = useState<Watchlist[]>([]);
  const [search, setSearch] = useState("");
  const [sortKey, setSortKey] = useState<SortKey>("trigger_date");
  const [sortDir, setSortDir] = useState<SortDir>("desc");
  const navigate = useNavigate();
  const { showToast } = useToast();
  const { lastMessage, isConnected } = useWebSocket();

  // Pagination state
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [total, setTotal] = useState(0);

  // Bulk selection
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [bulkProcessing, setBulkProcessing] = useState(false);

  // Presets
  const [presets, setPresets] = useState<ScreenerPreset[]>([]);
  const [presetsOpen, setPresetsOpen] = useState(false);
  const [showSavePreset, setShowSavePreset] = useState(false);
  const [presetName, setPresetName] = useState("");

  // Fetch watchlists and presets on mount
  useEffect(() => {
    client.get<Watchlist[]>("/watchlists").then(({ data }) => setWatchlists(data)).catch(() => {});
    client.get<ScreenerPreset[]>("/screener/presets").then(({ data }) => setPresets(data)).catch(() => {});
  }, []);

  const savePreset = async () => {
    if (!presetName.trim()) return;
    try {
      await client.post("/screener/presets", {
        name: presetName,
        filters: { status: statusFilter, grade: gradeFilter, watchlist: watchlistFilter, search },
      });
      const { data } = await client.get<ScreenerPreset[]>("/screener/presets");
      setPresets(data);
      setShowSavePreset(false);
      setPresetName("");
    } catch {}
  };

  const applyPreset = (preset: ScreenerPreset) => {
    setStatusFilter(preset.filters.status || "all");
    setGradeFilter(preset.filters.grade || "all");
    setWatchlistFilter(preset.filters.watchlist || "all");
    setSearch(preset.filters.search || "");
    setPresetsOpen(false);
  };

  const deletePreset = async (id: string) => {
    try {
      await client.delete(`/screener/presets/${id}`);
      setPresets((prev) => prev.filter((p) => p.id !== id));
    } catch {}
  };

  // Auto-refresh when WebSocket receives a data_updated event
  useEffect(() => {
    if (lastMessage?.type === "data_updated") {
      fetchSetups();
    }
  }, [lastMessage]);

  const fetchSetups = async () => {
    setLoading(true);
    try {
      const { data, headers } = await client.get<Setup[]>("/screener/setups", {
        params: {
          limit: pageSize,
          offset: (page - 1) * pageSize,
        },
      });
      setSetups(data);
      const totalCount = headers["x-total-count"];
      if (totalCount) {
        setTotal(parseInt(totalCount, 10));
      }
    } catch (err) {
      showToast(getErrorMessage(err), "error");
      setSetups([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchSetups();
  }, [page, pageSize]);

  // Get the selected watchlist's symbols for client-side filtering
  const watchlistSymbols = useMemo(() => {
    if (watchlistFilter === "all") return null;
    const wl = watchlists.find((w) => w.id === watchlistFilter);
    if (!wl) return null;
    return new Set(wl.symbols.map((s) => s.toUpperCase()));
  }, [watchlistFilter, watchlists]);

  const filtered = useMemo(() => {
    let result = [...setups];

    if (statusFilter !== "all") {
      result = result.filter((s) => s.status === statusFilter);
    }
    if (gradeFilter !== "all") {
      result = result.filter((s) => s.grade === gradeFilter);
    }
    if (watchlistSymbols) {
      result = result.filter((s) => watchlistSymbols.has(s.symbol.toUpperCase()));
    }
    if (search) {
      const q = search.toUpperCase();
      result = result.filter((s) => s.symbol.toUpperCase().includes(q));
    }

    result.sort((a, b) => {
      let aVal: string | number | null = null;
      let bVal: string | number | null = null;

      if (sortKey === "rr") {
        aVal = computeRR(a);
        bVal = computeRR(b);
      } else {
        aVal = a[sortKey] as string | number | null;
        bVal = b[sortKey] as string | number | null;
      }

      if (aVal === null) return 1;
      if (bVal === null) return -1;

      if (typeof aVal === "string" && typeof bVal === "string") {
        return sortDir === "asc"
          ? aVal.localeCompare(bVal)
          : bVal.localeCompare(aVal);
      }

      const diff = (aVal as number) - (bVal as number);
      return sortDir === "asc" ? diff : -diff;
    });

    return result;
  }, [setups, statusFilter, gradeFilter, watchlistSymbols, search, sortKey, sortDir]);

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortKey(key);
      setSortDir("asc");
    }
  };

  const SortIcon = ({ col }: { col: SortKey }) => {
    if (sortKey !== col) return <ArrowUpDown className="w-3 h-3 opacity-30" />;
    return sortDir === "asc" ? (
      <ArrowUp className="w-3 h-3 text-indigo-400" />
    ) : (
      <ArrowDown className="w-3 h-3 text-indigo-400" />
    );
  };

  const handleTakeTrade = (e: React.MouseEvent, setup: Setup) => {
    e.stopPropagation();
    const params = new URLSearchParams();
    if (setup.id) params.set("setup_id", setup.id);
    if (setup.symbol) params.set("symbol", setup.symbol);
    if (setup.entry != null) params.set("entry", String(setup.entry));
    if (setup.stop != null) params.set("stop", String(setup.stop));
    if (setup.direction) params.set("direction", setup.direction);
    navigate(`/journal?${params.toString()}`);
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
      setSelectedIds(new Set(filtered.map((s) => s.id)));
    }
  };

  const handleBulkDelete = async () => {
    if (selectedIds.size === 0) return;
    setBulkProcessing(true);
    try {
      await client.post("/screener/setups/bulk-delete", {
        ids: Array.from(selectedIds),
      });
      showToast(`Deleted ${selectedIds.size} setups`, "success");
      setSelectedIds(new Set());
      fetchSetups();
    } catch (err) {
      showToast(getErrorMessage(err), "error");
    } finally {
      setBulkProcessing(false);
    }
  };

  const handleBulkArchive = async () => {
    if (selectedIds.size === 0) return;
    setBulkProcessing(true);
    try {
      await client.post("/screener/setups/bulk-archive", {
        ids: Array.from(selectedIds),
      });
      showToast(`Archived ${selectedIds.size} setups`, "success");
      setSelectedIds(new Set());
      fetchSetups();
    } catch (err) {
      showToast(getErrorMessage(err), "error");
    } finally {
      setBulkProcessing(false);
    }
  };

  const columns: { key: SortKey; label: string }[] = [
    { key: "symbol", label: "Symbol" },
    { key: "direction", label: "Dir" },
    { key: "status", label: "Status" },
    { key: "grade", label: "Grade" },
    { key: "spring_type", label: "Spring" },
    { key: "entry", label: "Entry" },
    { key: "stop", label: "Stop" },
    { key: "tp1", label: "TP1" },
    { key: "tp2", label: "TP2" },
    { key: "rr", label: "R:R" },
    { key: "trigger_date", label: "Trigger" },
  ];

  return (
    <div className="p-3 sm:p-6 h-full flex flex-col">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
        <div>
          <h2 className="text-xl font-semibold text-slate-100">Screener</h2>
          <p className="text-sm text-slate-400">
            {filtered.length} setup{filtered.length !== 1 ? "s" : ""} found
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 sm:gap-3">
          {selectedIds.size > 0 && (
            <>
              <span className="text-xs text-slate-400">{selectedIds.size} selected</span>
              <button
                onClick={handleBulkArchive}
                disabled={bulkProcessing}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-yellow-600/20 hover:bg-yellow-600/30 rounded-lg text-xs font-medium text-yellow-400 transition-colors disabled:opacity-50"
              >
                <Archive className="w-3.5 h-3.5" />
                Archive
              </button>
              <button
                onClick={handleBulkDelete}
                disabled={bulkProcessing}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-red-600/20 hover:bg-red-600/30 rounded-lg text-xs font-medium text-red-400 transition-colors disabled:opacity-50"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Delete
              </button>
            </>
          )}
          <div
            className="flex items-center gap-1.5 text-xs"
            title={isConnected ? "Live updates active" : "Live updates disconnected"}
          >
            <Zap className={`w-3.5 h-3.5 ${isConnected ? "text-emerald-400" : "text-slate-500"}`} />
            <span className={isConnected ? "text-emerald-400" : "text-slate-500"}>
              {isConnected ? "Live" : "Offline"}
            </span>
          </div>
          <button
            onClick={() => downloadFile("/export/setups?format=csv", "setups.csv")}
            className="flex items-center gap-2 px-3 py-1.5 bg-slate-700 hover:bg-slate-600 rounded-lg text-sm text-slate-300 transition-colors"
          >
            <Download className="w-4 h-4" />
            Export
          </button>
          <button
            onClick={fetchSetups}
            className="flex items-center gap-2 px-3 py-1.5 bg-slate-700 hover:bg-slate-600 rounded-lg text-sm text-slate-300 transition-colors"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3 mb-4">
        <Filter className="w-4 h-4 text-slate-400" />

        {/* Presets Dropdown */}
        <div className="relative">
          <button
            onClick={() => setPresetsOpen((v) => !v)}
            className="flex items-center gap-1.5 bg-slate-800 text-slate-200 text-sm rounded-lg px-3 py-1.5 border border-slate-700 hover:border-indigo-500 transition-colors"
          >
            <Save className="w-3.5 h-3.5" />
            Presets
            <ChevronDown className="w-3 h-3" />
          </button>
          {presetsOpen && (
            <div className="absolute left-0 top-9 w-52 bg-slate-800 border border-slate-700 rounded-lg shadow-xl z-30 overflow-hidden">
              {presets.map((p) => (
                <div
                  key={p.id}
                  className="flex items-center justify-between px-3 py-2 hover:bg-slate-700/50 cursor-pointer text-sm text-slate-200"
                >
                  <span onClick={() => applyPreset(p)} className="flex-1">{p.name}</span>
                  <button
                    onClick={(e) => { e.stopPropagation(); deletePreset(p.id); }}
                    className="p-0.5 hover:text-red-400 text-slate-500"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              ))}
              <div
                onClick={() => { setPresetsOpen(false); setShowSavePreset(true); }}
                className="px-3 py-2 hover:bg-slate-700/50 cursor-pointer text-sm text-indigo-400 border-t border-slate-700"
              >
                + Save Current Filters
              </div>
            </div>
          )}
        </div>

        {/* Save Preset Modal */}
        {showSavePreset && (
          <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50">
            <div className="bg-slate-800 rounded-lg shadow-xl border border-slate-700 w-full max-w-sm mx-4 p-6">
              <h3 className="text-lg font-semibold text-slate-100 mb-4">Save Preset</h3>
              <input
                type="text"
                value={presetName}
                onChange={(e) => setPresetName(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && savePreset()}
                className="w-full bg-slate-700 text-slate-200 text-sm rounded-lg px-3 py-2 border border-slate-600 focus:outline-none focus:border-indigo-500 mb-4"
                placeholder="Preset name..."
                autoFocus
              />
              <div className="flex justify-end gap-3">
                <button onClick={() => setShowSavePreset(false)} className="px-4 py-2 bg-slate-700 hover:bg-slate-600 rounded-lg text-sm text-slate-300">Cancel</button>
                <button onClick={savePreset} className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 rounded-lg text-sm font-medium text-white">Save</button>
              </div>
            </div>
          </div>
        )}

        <input
          type="text"
          placeholder="Search symbol..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="bg-slate-800 text-slate-200 text-sm rounded-lg px-3 py-1.5 w-48 border border-slate-700 focus:outline-none focus:border-indigo-500 placeholder:text-slate-500"
        />

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="bg-slate-800 text-slate-200 text-sm rounded-lg px-3 py-1.5 border border-slate-700 focus:outline-none focus:border-indigo-500"
        >
          <option value="all">All Status</option>
          <option value="forming">Forming</option>
          <option value="triggered">Triggered</option>
          <option value="invalidated">Invalidated</option>
          <option value="expired">Expired</option>
        </select>

        <select
          value={gradeFilter}
          onChange={(e) => setGradeFilter(e.target.value)}
          className="bg-slate-800 text-slate-200 text-sm rounded-lg px-3 py-1.5 border border-slate-700 focus:outline-none focus:border-indigo-500"
        >
          <option value="all">All Grades</option>
          <option value="A+">A+</option>
          <option value="A">A</option>
          <option value="B">B</option>
        </select>

        <select
          value={watchlistFilter}
          onChange={(e) => setWatchlistFilter(e.target.value)}
          className="bg-slate-800 text-slate-200 text-sm rounded-lg px-3 py-1.5 border border-slate-700 focus:outline-none focus:border-indigo-500"
        >
          <option value="all">All Symbols</option>
          {watchlists.map((wl) => (
            <option key={wl.id} value={wl.id}>
              {wl.name}
            </option>
          ))}
        </select>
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
              {columns.map(({ key, label }) => (
                <th
                  key={key}
                  onClick={() => toggleSort(key)}
                  className="px-4 py-3 text-left text-xs font-medium text-slate-400 uppercase tracking-wider cursor-pointer hover:text-slate-200 select-none"
                >
                  <div className="flex items-center gap-1">
                    {label}
                    <SortIcon col={key} />
                  </div>
                </th>
              ))}
              <th className="px-4 py-3 text-left text-xs font-medium text-slate-400 uppercase tracking-wider">
                Actions
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-700/50">
            {loading ? (
              <tr>
                <td
                  colSpan={columns.length + 2}
                  className="px-4 py-12 text-center text-slate-400"
                >
                  <RefreshCw className="w-5 h-5 animate-spin mx-auto mb-2" />
                  Loading setups...
                </td>
              </tr>
            ) : filtered.length === 0 ? (
              <tr>
                <td
                  colSpan={columns.length + 2}
                  className="px-4 py-12 text-center text-slate-500"
                >
                  No setups found. Adjust your filters or wait for new
                  detections.
                </td>
              </tr>
            ) : (
              filtered.map((setup, idx) => {
                const rr = computeRR(setup);
                return (
                  <tr
                    key={setup.id}
                    onClick={() => navigate(`/chart/${setup.symbol}`)}
                    className={`cursor-pointer transition-colors hover:bg-slate-700/50 ${
                      idx % 2 === 0 ? "bg-slate-800/50" : "bg-slate-800/30"
                    }`}
                  >
                    <td className="px-3 py-3 w-10" onClick={(e) => e.stopPropagation()}>
                      <button onClick={() => toggleSelect(setup.id)} className="text-slate-400 hover:text-slate-200">
                        {selectedIds.has(setup.id) ? (
                          <CheckSquare className="w-4 h-4 text-indigo-400" />
                        ) : (
                          <Square className="w-4 h-4" />
                        )}
                      </button>
                    </td>
                    <td className="px-4 py-3 font-mono font-semibold text-slate-100">
                      {setup.symbol}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`text-xs font-medium px-2 py-0.5 rounded ${
                          setup.direction === "long"
                            ? "text-emerald-400 bg-emerald-400/10"
                            : "text-red-400 bg-red-400/10"
                        }`}
                      >
                        {setup.direction.toUpperCase()}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`text-xs font-medium px-2 py-0.5 rounded ${
                          statusColors[setup.status] ||
                          "text-slate-400 bg-slate-400/10"
                        }`}
                      >
                        {setup.status}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`text-xs font-bold px-2 py-0.5 rounded ${
                          gradeColors[setup.grade || ""] ||
                          "text-slate-400 bg-slate-400/10"
                        }`}
                      >
                        {setup.grade || "-"}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-slate-300">
                      {setup.spring_type || "-"}
                    </td>
                    <td className="px-4 py-3 font-mono text-slate-200">
                      {formatPrice(setup.entry)}
                    </td>
                    <td className="px-4 py-3 font-mono text-red-400">
                      {formatPrice(setup.stop)}
                    </td>
                    <td className="px-4 py-3 font-mono text-emerald-400">
                      {formatPrice(setup.tp1)}
                    </td>
                    <td className="px-4 py-3 font-mono text-emerald-400">
                      {formatPrice(setup.tp2)}
                    </td>
                    <td className="px-4 py-3 font-mono text-indigo-400">
                      {rr !== null ? `${rr}:1` : "-"}
                    </td>
                    <td className="px-4 py-3 text-slate-400 text-xs">
                      {setup.trigger_date || "-"}
                    </td>
                    <td className="px-4 py-3">
                      {setup.status === "triggered" && (
                        <button
                          onClick={(e) => handleTakeTrade(e, setup)}
                          className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-500 rounded text-xs font-medium text-white transition-colors whitespace-nowrap"
                        >
                          Take Trade
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })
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
    </div>
  );
}
