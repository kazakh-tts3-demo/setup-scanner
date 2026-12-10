import { useState, useEffect } from "react";
import { Monitor, Trash2, Loader2, ShieldAlert } from "lucide-react";
import client from "../api/client";

interface UserSession {
  id: string;
  ip_address: string | null;
  user_agent: string | null;
  is_active: boolean;
  created_at: string;
  last_active: string | null;
}

export default function Sessions() {
  const [sessions, setSessions] = useState<UserSession[]>([]);
  const [loading, setLoading] = useState(true);
  const [revoking, setRevoking] = useState(false);

  const fetchSessions = async () => {
    try {
      const { data } = await client.get<UserSession[]>("/sessions");
      setSessions(data);
    } catch {
      // silent
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { fetchSessions(); }, []);

  const revokeSession = async (id: string) => {
    await client.delete(`/sessions/${id}`);
    fetchSessions();
  };

  const revokeAll = async () => {
    setRevoking(true);
    try {
      await client.delete("/sessions");
      fetchSessions();
    } finally {
      setRevoking(false);
    }
  };

  const truncateUA = (ua: string | null) => {
    if (!ua) return "Unknown";
    return ua.length > 60 ? ua.slice(0, 60) + "..." : ua;
  };

  return (
    <div className="p-6 h-full overflow-auto">
      <div className="max-w-4xl mx-auto space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-xl font-semibold text-slate-100">Active Sessions</h2>
            <p className="text-sm text-slate-400">Manage your login sessions</p>
          </div>
          <button
            onClick={revokeAll}
            disabled={revoking}
            className="flex items-center gap-2 px-4 py-2 bg-red-600 hover:bg-red-500 disabled:opacity-50 rounded-lg text-sm font-medium text-white transition-colors"
          >
            {revoking ? <Loader2 className="w-4 h-4 animate-spin" /> : <ShieldAlert className="w-4 h-4" />}
            Revoke All Sessions
          </button>
        </div>

        <div className="bg-slate-800 rounded-lg border border-slate-700 overflow-hidden">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-700 text-slate-400">
                <th className="text-left px-4 py-3 font-medium">IP Address</th>
                <th className="text-left px-4 py-3 font-medium">Device / Browser</th>
                <th className="text-left px-4 py-3 font-medium">Created</th>
                <th className="text-left px-4 py-3 font-medium">Last Active</th>
                <th className="text-right px-4 py-3 font-medium">Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan={5} className="text-center py-8"><Loader2 className="w-5 h-5 animate-spin text-indigo-400 inline" /></td></tr>
              ) : sessions.length === 0 ? (
                <tr><td colSpan={5} className="text-center py-8 text-slate-500">No active sessions</td></tr>
              ) : (
                sessions.map((s) => (
                  <tr key={s.id} className="border-b border-slate-700/50 hover:bg-slate-700/30">
                    <td className="px-4 py-3 font-mono text-slate-200">{s.ip_address || "—"}</td>
                    <td className="px-4 py-3 text-slate-300 text-xs">{truncateUA(s.user_agent)}</td>
                    <td className="px-4 py-3 text-slate-400">{new Date(s.created_at).toLocaleString()}</td>
                    <td className="px-4 py-3 text-slate-400">{s.last_active ? new Date(s.last_active).toLocaleString() : "—"}</td>
                    <td className="px-4 py-3 text-right">
                      <button onClick={() => revokeSession(s.id)} className="p-1 rounded hover:bg-red-500/20 text-slate-400 hover:text-red-400 transition-colors">
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
