import { useState, useEffect, useMemo } from "react";
import {
  Calendar,
  Search,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  Loader2,
  Info,
} from "lucide-react";
import client, { getErrorMessage } from "../api/client";
import type { EarningsEvent } from "../api/types";
import { useToast } from "../components/Toast";

type SortKey = "symbol" | "report_date" | "fiscal_quarter" | "estimate";
type SortDir = "asc" | "desc";

function daysUntil(dateStr: string): number {
  const target = new Date(dateStr + "T00:00:00");
  const now = new Date();
  now.setHours(0, 0, 0, 0);
  return Math.ceil((target.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));
}

export default function Earnings() {
  const [events, setEvents] = useState<EarningsEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState("");
  const [sortKey, setSortKey] = useState<SortKey>("report_date");
  const [sortDir, setSortDir] = useState<SortDir>("asc");
  const [noApiKey, setNoApiKey] = useState(false);
  const { showToast } = useToast();

  const fetchEarnings = async () => {
    setLoading(true);
    try {
      const { data } = await client.get<EarningsEvent[]>(
        "/earnings/upcoming"
      );
      if (data.length === 0) {
        // Could be no API key or no data
        setNoApiKey(true);
      } else {
        setNoApiKey(false);
      }
      setEvents(data);
    } catch (err) {
      showToast(getErrorMessage(err), "error");
      setEvents([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchEarnings();
  }, []);

  const filtered = useMemo(() => {
    if (!filter.trim()) return events;
    const term = filter.trim().toUpperCase();
    return events.filter((e) => e.symbol.includes(term));
  }, [events, filter]);

  const sorted = useMemo(() => {
    const result = [...filtered];
    result.sort((a, b) => {
      let aVal: string | number | null;
      let bVal: string | number | null;

      if (sortKey === "estimate") {
        aVal = a.estimate;
        bVal = b.estimate;
        if (aVal === null && bVal === null) return 0;
        if (aVal === null) return 1;
        if (bVal === null) return -1;
        const diff = (aVal as number) - (bVal as number);
        return sortDir === "asc" ? diff : -diff;
      }

      aVal = a[sortKey] || "";
      bVal = b[sortKey] || "";
      const cmp = (aVal as string).localeCompare(bVal as string);
      return sortDir === "asc" ? cmp : -cmp;
    });
    return result;
  }, [filtered, sortKey, sortDir]);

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

  const columns: { key: SortKey; label: string }[] = [
    { key: "symbol", label: "Symbol" },
    { key: "report_date", label: "Report Date" },
    { key: "fiscal_quarter", label: "Fiscal Quarter" },
    { key: "estimate", label: "Estimate" },
  ];

  if (loading) {
    return (
      <div className="p-6 h-full flex items-center justify-center">
        <div className="flex items-center gap-2 text-slate-400">
          <Loader2 className="w-5 h-5 animate-spin" />
          <span className="text-sm">Loading earnings calendar...</span>
        </div>
      </div>
    );
  }

  return (
    <div className="p-6 h-full flex flex-col">
      {/* Header */}
      <div className="flex items-center justify-between mb-4">
        <div>
          <h2 className="text-xl font-semibold text-slate-100">
            Earnings Calendar
          </h2>
          <p className="text-sm text-slate-400">
            Upcoming earnings report dates
          </p>
        </div>
      </div>

      {/* API key warning */}
      {noApiKey && (
        <div className="bg-indigo-500/10 border border-indigo-500/30 rounded-lg p-4 mb-4 flex items-start gap-3">
          <Info className="w-5 h-5 text-indigo-400 shrink-0 mt-0.5" />
          <div>
            <p className="text-sm text-indigo-300 font-medium">
              No Alpha Vantage API key configured
            </p>
            <p className="text-xs text-indigo-400/70 mt-1">
              Set the ALPHAVANTAGE_API_KEY environment variable to enable
              earnings data. Get a free key at alphavantage.co.
            </p>
          </div>
        </div>
      )}

      {/* Filter */}
      <div className="mb-4 max-w-sm">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
          <input
            type="text"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder="Filter by symbol..."
            className="w-full bg-slate-700 text-slate-200 text-sm rounded-lg pl-10 pr-3 py-2 border border-slate-600 focus:outline-none focus:border-indigo-500"
          />
        </div>
      </div>

      {/* Table */}
      <div className="flex-1 overflow-auto rounded-lg border border-slate-700">
        <table className="w-full text-sm">
          <thead className="bg-slate-800 sticky top-0 z-10">
            <tr>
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
                Status
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-700/50">
            {sorted.length === 0 ? (
              <tr>
                <td
                  colSpan={5}
                  className="px-4 py-12 text-center text-slate-500"
                >
                  {noApiKey
                    ? "Configure an API key to load earnings data"
                    : "No earnings events found"}
                </td>
              </tr>
            ) : (
              sorted.map((event, idx) => {
                const days = daysUntil(event.report_date);
                const isUrgent = days >= 0 && days <= 5;

                return (
                  <tr
                    key={`${event.symbol}-${event.report_date}-${idx}`}
                    className={`transition-colors hover:bg-slate-700/50 ${
                      idx % 2 === 0 ? "bg-slate-800/50" : "bg-slate-800/30"
                    }`}
                  >
                    <td className="px-4 py-4 font-mono font-semibold text-slate-100">
                      {event.symbol}
                    </td>
                    <td className="px-4 py-4 font-mono text-slate-200">
                      {event.report_date}
                    </td>
                    <td className="px-4 py-4 text-slate-300">
                      {event.fiscal_quarter || "-"}
                    </td>
                    <td className="px-4 py-4 font-mono text-slate-200">
                      {event.estimate !== null
                        ? `$${event.estimate.toFixed(2)}`
                        : "-"}
                    </td>
                    <td className="px-4 py-4">
                      {isUrgent ? (
                        <span className="text-xs font-medium px-2 py-0.5 rounded bg-red-500/10 text-red-400">
                          {days === 0
                            ? "Today"
                            : days === 1
                              ? "Tomorrow"
                              : `${days} days`}
                        </span>
                      ) : days > 5 ? (
                        <span className="text-xs font-medium px-2 py-0.5 rounded bg-slate-500/10 text-slate-400">
                          {days} days
                        </span>
                      ) : (
                        <span className="text-xs font-medium px-2 py-0.5 rounded bg-slate-500/10 text-slate-500">
                          Past
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
