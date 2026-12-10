import { useState, useEffect } from "react";
import { FileText, Loader2, ChevronDown } from "lucide-react";
import client from "../api/client";

interface AuditEntry {
  id: string;
  user_id: string;
  action: string;
  resource_type: string;
  resource_id: string | null;
  details: Record<string, unknown> | null;
  ip_address: string | null;
  created_at: string;
}

export default function AuditLog() {
  const [entries, setEntries] = useState<AuditEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [offset, setOffset] = useState(0);
  const [hasMore, setHasMore] = useState(true);
  const limit = 50;

  const fetchLogs = async (off: number, append = false) => {
    setLoading(true);
    try {
      const { data } = await client.get<AuditEntry[]>("/audit-log", { params: { limit, offset: off } });
      if (append) {
        setEntries((prev) => [...prev, ...data]);
      } else {
        setEntries(data);
      }
      setHasMore(data.length === limit);
    } catch {
      // silent
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { fetchLogs(0); }, []);

  const loadMore = () => {
    const newOffset = offset + limit;
    setOffset(newOffset);
    fetchLogs(newOffset, true);
  };

  const getActionColor = (action: string) => {
    if (action.includes("login") || action.includes("register")) return "text-blue-400";
    if (action.includes("delete") || action.includes("disable")) return "text-red-400";
    if (action.includes("create") || action.includes("enable")) return "text-emerald-400";
    return "text-slate-300";
  };

  return (
    <div className="p-6 h-full overflow-auto">
      <div className="max-w-5xl mx-auto space-y-6">
        <div>
          <h2 className="text-xl font-semibold text-slate-100">Audit Log</h2>
          <p className="text-sm text-slate-400">Account activity history</p>
        </div>

        <div className="bg-slate-800 rounded-lg border border-slate-700 overflow-hidden">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-700 text-slate-400">
                <th className="text-left px-4 py-3 font-medium">Timestamp</th>
                <th className="text-left px-4 py-3 font-medium">Action</th>
                <th className="text-left px-4 py-3 font-medium">Resource</th>
                <th className="text-left px-4 py-3 font-medium">ID</th>
                <th className="text-left px-4 py-3 font-medium">IP</th>
              </tr>
            </thead>
            <tbody>
              {entries.length === 0 && !loading ? (
                <tr><td colSpan={5} className="text-center py-8 text-slate-500">No audit log entries</td></tr>
              ) : (
                entries.map((e) => (
                  <tr key={e.id} className="border-b border-slate-700/50 hover:bg-slate-700/30">
                    <td className="px-4 py-3 text-slate-400 whitespace-nowrap">
                      {new Date(e.created_at).toLocaleString()}
                    </td>
                    <td className={`px-4 py-3 font-medium ${getActionColor(e.action)}`}>{e.action}</td>
                    <td className="px-4 py-3 text-slate-300">{e.resource_type}</td>
                    <td className="px-4 py-3 text-slate-400 font-mono text-xs">{e.resource_id ? e.resource_id.slice(0, 8) : "—"}</td>
                    <td className="px-4 py-3 text-slate-400">{e.ip_address || "—"}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>

          {loading && (
            <div className="flex justify-center py-4"><Loader2 className="w-5 h-5 animate-spin text-indigo-400" /></div>
          )}

          {hasMore && !loading && entries.length > 0 && (
            <div className="flex justify-center py-3 border-t border-slate-700">
              <button onClick={loadMore} className="flex items-center gap-1 text-sm text-indigo-400 hover:text-indigo-300 transition-colors">
                <ChevronDown className="w-4 h-4" /> Load More
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
