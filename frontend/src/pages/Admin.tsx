import { useState, useEffect } from "react";
import { UserCog, Users, BarChart3, Database, Shield } from "lucide-react";
import { useNavigate } from "react-router-dom";
import client, { getErrorMessage } from "../api/client";
import type { AdminUser, AdminStats, User } from "../api/types";
import { useToast } from "../components/Toast";

export default function Admin() {
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const navigate = useNavigate();
  const { showToast } = useToast();

  useEffect(() => {
    client
      .get<User>("/auth/me")
      .then(({ data }) => {
        setCurrentUser(data);
        if (data.role !== "admin") {
          navigate("/");
        }
      })
      .catch(() => navigate("/"));
  }, []);

  const fetchData = async () => {
    setLoading(true);
    try {
      const [usersRes, statsRes] = await Promise.all([
        client.get<AdminUser[]>("/admin/users"),
        client.get<AdminStats>("/admin/stats"),
      ]);
      setUsers(usersRes.data);
      setStats(statsRes.data);
    } catch (err) {
      showToast(getErrorMessage(err), "error");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (currentUser?.role === "admin") {
      fetchData();
    }
  }, [currentUser]);

  const toggleRole = async (userId: string, currentRole: string) => {
    const newRole = currentRole === "admin" ? "user" : "admin";
    try {
      await client.put(`/admin/users/${userId}/role`, { role: newRole });
      showToast(`Role updated to ${newRole}`, "success");
      fetchData();
    } catch (err) {
      showToast(getErrorMessage(err), "error");
    }
  };

  const toggleActive = async (userId: string, isActive: boolean) => {
    try {
      await client.put(`/admin/users/${userId}/active`, {
        is_active: !isActive,
      });
      showToast(
        `User ${!isActive ? "enabled" : "disabled"}`,
        "success"
      );
      fetchData();
    } catch (err) {
      showToast(getErrorMessage(err), "error");
    }
  };

  if (!currentUser || currentUser.role !== "admin") {
    return (
      <div className="p-6 flex items-center justify-center h-full text-slate-500">
        Access denied. Admin only.
      </div>
    );
  }

  return (
    <div className="p-3 sm:p-6 h-full overflow-y-auto">
      <div className="mb-6">
        <h2 className="text-xl font-semibold text-slate-100">Admin Panel</h2>
        <p className="text-sm text-slate-400">System management and user administration</p>
      </div>

      {/* Stats */}
      {stats && (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-6">
          <StatCard
            label="Users"
            value={stats.total_users.toString()}
            icon={<Users className="w-4 h-4" />}
          />
          <StatCard
            label="Setups"
            value={stats.total_setups.toString()}
            icon={<BarChart3 className="w-4 h-4" />}
          />
          <StatCard
            label="Trades"
            value={stats.total_trades.toString()}
            icon={<BarChart3 className="w-4 h-4" />}
          />
          <StatCard
            label="Bars"
            value={stats.total_bars.toLocaleString()}
            icon={<Database className="w-4 h-4" />}
          />
        </div>
      )}

      {/* Users Table */}
      <div className="bg-slate-800 rounded-lg border border-slate-700">
        <div className="px-4 py-3 border-b border-slate-700">
          <h3 className="text-sm font-semibold text-slate-300 flex items-center gap-2">
            <UserCog className="w-4 h-4" />
            User Management
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-700">
                {["Email", "Role", "Status", "Registered", "Actions"].map(
                  (h) => (
                    <th
                      key={h}
                      className="px-4 py-3 text-left text-xs font-medium text-slate-400 uppercase tracking-wider"
                    >
                      {h}
                    </th>
                  )
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-700/50">
              {loading ? (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-slate-400">
                    Loading users...
                  </td>
                </tr>
              ) : users.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-slate-500">
                    No users found
                  </td>
                </tr>
              ) : (
                users.map((user) => (
                  <tr key={user.id} className="hover:bg-slate-700/30 transition-colors">
                    <td className="px-4 py-3 text-slate-200">{user.email}</td>
                    <td className="px-4 py-3">
                      <span
                        className={`text-xs font-medium px-2 py-0.5 rounded ${
                          user.role === "admin"
                            ? "text-indigo-400 bg-indigo-400/10"
                            : "text-slate-400 bg-slate-400/10"
                        }`}
                      >
                        {user.role}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`text-xs font-medium px-2 py-0.5 rounded ${
                          user.is_active
                            ? "text-emerald-400 bg-emerald-400/10"
                            : "text-red-400 bg-red-400/10"
                        }`}
                      >
                        {user.is_active ? "Active" : "Disabled"}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-400">
                      {new Date(user.created_at).toLocaleDateString()}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <button
                          onClick={() => toggleRole(user.id, user.role)}
                          className="px-2.5 py-1 bg-slate-700 hover:bg-slate-600 rounded text-xs text-slate-300 transition-colors"
                        >
                          {user.role === "admin" ? "Make User" : "Make Admin"}
                        </button>
                        <button
                          onClick={() => toggleActive(user.id, user.is_active)}
                          className={`px-2.5 py-1 rounded text-xs transition-colors ${
                            user.is_active
                              ? "bg-red-600/20 hover:bg-red-600/30 text-red-400"
                              : "bg-emerald-600/20 hover:bg-emerald-600/30 text-emerald-400"
                          }`}
                        >
                          {user.is_active ? "Disable" : "Enable"}
                        </button>
                      </div>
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

function StatCard({
  label,
  value,
  icon,
}: {
  label: string;
  value: string;
  icon: React.ReactNode;
}) {
  return (
    <div className="bg-slate-800 rounded-lg border border-slate-700 p-4">
      <div className="flex items-center gap-2 text-slate-400 mb-2">
        {icon}
        <span className="text-xs font-medium uppercase tracking-wider">
          {label}
        </span>
      </div>
      <p className="text-xl font-semibold font-mono text-slate-100">{value}</p>
    </div>
  );
}
