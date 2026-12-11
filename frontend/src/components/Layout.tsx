import { useState, useEffect, useRef } from "react";
import { NavLink, Outlet, useNavigate } from "react-router-dom";
import {
  Home,
  LayoutGrid,
  CandlestickChart,
  BookOpen,
  List,
  FlaskConical,
  Newspaper,
  Calendar,
  Bell,
  BarChart3,
  Link,
  Target,
  GitCompareArrows,
  ShieldAlert,
  Settings,
  Keyboard,
  DollarSign,
  CalendarDays,
  Grid3X3,
  LayoutPanelLeft,
  FileText,
  Monitor,
  Landmark,
  UserCog,
  Crosshair,
  AlertTriangle,
  CheckCircle,
  Scan,
} from "lucide-react";
import ShortcutsHelp from "./ShortcutsHelp";
import OnboardingTour from "./OnboardingTour";
import { useTheme } from "../hooks/useTheme";
import { useKeyboardShortcuts } from "../hooks/useKeyboardShortcuts";
import client from "../api/client";
import type { AppNotification, User } from "../api/types";

interface LayoutProps {
  onLogout: () => void;
  userEmail?: string;
}

const navItems = [
  { to: "/", icon: Home, label: "Dashboard", shortcut: "1" },
  { to: "/screener", icon: LayoutGrid, label: "Screener", shortcut: "2" },
  { to: "/chart", icon: CandlestickChart, label: "Chart", shortcut: "3" },
  { to: "/journal", icon: BookOpen, label: "Journal", shortcut: "4" },
  { to: "/watchlists", icon: List, label: "Watchlists" },
  { to: "/backtest", icon: FlaskConical, label: "Backtest" },
  { to: "/news", icon: Newspaper, label: "News" },
  { to: "/earnings", icon: Calendar, label: "Earnings" },
  { to: "/alerts", icon: Bell, label: "Alerts" },
  { to: "/sectors", icon: BarChart3, label: "Sectors" },
  { to: "/reference", icon: Link, label: "Reference" },
  { to: "/pattern-stats", icon: Target, label: "Patterns" },
  { to: "/compare", icon: GitCompareArrows, label: "Compare" },
  { to: "/risk", icon: ShieldAlert, label: "Risk" },
  { to: "/price-alerts", icon: DollarSign, label: "Price$" },
  { to: "/calendar", icon: CalendarDays, label: "Calendar" },
  { to: "/correlation", icon: Grid3X3, label: "Correlate" },
  { to: "/multi-chart", icon: LayoutPanelLeft, label: "Multi" },
  { to: "/attribution", icon: BarChart3, label: "Attrib." },
  { to: "/heatmap", icon: Crosshair, label: "Heatmap" },
  { to: "/notes", icon: FileText, label: "Notes" },
  { to: "/goals", icon: Target, label: "Goals" },
  { to: "/econ-calendar", icon: Landmark, label: "Economy" },
  { to: "/data-quality", icon: ShieldAlert, label: "Quality" },
  { to: "/audit-log", icon: FileText, label: "Audit" },
  { to: "/sessions", icon: Monitor, label: "Sessions" },
  { to: "/settings", icon: Settings, label: "Settings" },
];

function NotificationCategoryIcon({ category }: { category: string }) {
  if (category === "alert") return <AlertTriangle className="w-3.5 h-3.5 text-yellow-400" />;
  if (category === "setup") return <Scan className="w-3.5 h-3.5 text-indigo-400" />;
  if (category === "scan") return <Scan className="w-3.5 h-3.5 text-blue-400" />;
  return <CheckCircle className="w-3.5 h-3.5 text-emerald-400" />;
}

function timeAgo(dateStr: string): string {
  const diff = Date.now() - new Date(dateStr).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
}

export default function Layout({ onLogout, userEmail }: LayoutProps) {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const { theme, toggleTheme } = useTheme();
  const { showHelp, closeHelp, toggleHelp } = useKeyboardShortcuts();
  const navigate = useNavigate();

  // Notifications
  const [unreadCount, setUnreadCount] = useState(0);
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const notifRef = useRef<HTMLDivElement>(null);

  // User role for admin nav
  const [userRole, setUserRole] = useState<string>("user");

  useEffect(() => {
    client.get<User>("/auth/me").then(({ data }) => setUserRole(data.role)).catch(() => {});
  }, []);

  useEffect(() => {
    const fetchCount = () => {
      client.get<{ count: number }>("/notifications/unread-count")
        .then(({ data }) => setUnreadCount(data.count))
        .catch(() => {});
    };
    fetchCount();
    const interval = setInterval(fetchCount, 30000);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    if (notifOpen) {
      client.get<AppNotification[]>("/notifications")
        .then(({ data }) => setNotifications(data))
        .catch(() => setNotifications([]));
    }
  }, [notifOpen]);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setNotifOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const markAllRead = async () => {
    try {
      await client.post("/notifications/mark-all-read");
      setUnreadCount(0);
      setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
    } catch {}
  };

  const handleNotifClick = async (notif: AppNotification) => {
    if (!notif.read) {
      try {
        await client.post(`/notifications/${notif.id}/read`);
        setUnreadCount((c) => Math.max(0, c - 1));
        setNotifications((prev) =>
          prev.map((n) => (n.id === notif.id ? { ...n, read: true } : n))
        );
      } catch {}
    }
    if (notif.link) {
      navigate(notif.link);
      setNotifOpen(false);
    }
  };

  const allNavItems = [
    ...navItems,
    ...(userRole === "admin"
      ? [{ to: "/admin", icon: UserCog, label: "Admin" }]
      : []),
  ];

  return (
    <div className="h-screen flex flex-col bg-gray-50 dark:bg-slate-900 text-gray-900 dark:text-slate-100">
      {/* Top bar with notification bell injected */}
      <header className="h-14 bg-white dark:bg-slate-800 border-b border-gray-200 dark:border-slate-700 flex items-center justify-between px-4 md:px-6 shrink-0">
        <div className="flex items-center gap-3 md:gap-4">
          <button
            onClick={() => setSidebarOpen((prev) => !prev)}
            className="p-1.5 rounded-lg hover:bg-gray-100 dark:hover:bg-slate-700 text-gray-500 dark:text-slate-400 transition-colors md:hidden"
            title="Toggle menu"
          >
            <LayoutGrid className="w-5 h-5" />
          </button>
          <h1
            className="text-lg font-semibold text-gray-900 dark:text-slate-100 tracking-tight cursor-pointer"
            onClick={() => navigate("/")}
          >
            Setup Scanner
          </h1>
          <span className="text-xs text-gray-400 dark:text-slate-500 font-mono hidden sm:inline">WYCKOFF</span>
        </div>

        <div className="flex items-center gap-3 text-gray-500 dark:text-slate-400">
          {/* Notification Bell */}
          <div ref={notifRef} className="relative">
            <button
              onClick={() => setNotifOpen((v) => !v)}
              className="p-1.5 rounded-lg hover:bg-gray-100 dark:hover:bg-slate-700 transition-colors relative"
              title="Notifications"
            >
              <Bell className="w-4 h-4" />
              {unreadCount > 0 && (
                <span className="absolute -top-0.5 -right-0.5 w-4 h-4 bg-red-500 rounded-full text-[9px] font-bold text-white flex items-center justify-center">
                  {unreadCount > 9 ? "9+" : unreadCount}
                </span>
              )}
            </button>

            {notifOpen && (
              <div className="absolute right-0 top-10 w-80 bg-slate-800 border border-slate-700 rounded-lg shadow-xl z-50 overflow-hidden">
                <div className="flex items-center justify-between px-4 py-2.5 border-b border-slate-700">
                  <span className="text-sm font-semibold text-slate-100">Notifications</span>
                  {unreadCount > 0 && (
                    <button onClick={markAllRead} className="text-xs text-indigo-400 hover:text-indigo-300">
                      Mark all read
                    </button>
                  )}
                </div>
                <div className="max-h-72 overflow-y-auto">
                  {notifications.length === 0 ? (
                    <p className="px-4 py-6 text-center text-sm text-slate-500">No notifications</p>
                  ) : (
                    notifications.map((n) => (
                      <div
                        key={n.id}
                        onClick={() => handleNotifClick(n)}
                        className={`px-4 py-2.5 cursor-pointer border-b border-slate-700/50 hover:bg-slate-700/50 transition-colors ${!n.read ? "bg-indigo-500/5" : ""}`}
                      >
                        <div className="flex items-start gap-2.5">
                          <NotificationCategoryIcon category={n.category} />
                          <div className="flex-1 min-w-0">
                            <p className={`text-sm ${!n.read ? "text-slate-100 font-medium" : "text-slate-300"}`}>{n.title}</p>
                            <p className="text-xs text-slate-500 truncate">{n.message}</p>
                            <p className="text-[10px] text-slate-600 mt-0.5">{timeAgo(n.created_at)}</p>
                          </div>
                          {!n.read && <div className="w-2 h-2 rounded-full bg-indigo-400 mt-1.5 shrink-0" />}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>

          <button
            onClick={toggleTheme}
            className="p-1.5 rounded-lg hover:bg-gray-100 dark:hover:bg-slate-700 transition-colors"
            title={theme === "dark" ? "Light mode" : "Dark mode"}
          >
            {theme === "dark" ? "☀️" : "🌙"}
          </button>

          {userEmail && (
            <span className="text-sm text-gray-700 dark:text-slate-300 hidden md:inline">{userEmail}</span>
          )}
          <button
            onClick={onLogout}
            className="p-1.5 rounded-lg hover:bg-gray-100 dark:hover:bg-slate-700 transition-colors text-sm"
            title="Logout"
          >
            Logout
          </button>
        </div>
      </header>

      <div className="flex flex-1 overflow-hidden relative">
        {/* Overlay backdrop (mobile only) */}
        {sidebarOpen && (
          <div
            className="fixed inset-0 bg-black/50 z-30 md:hidden"
            onClick={() => setSidebarOpen(false)}
          />
        )}

        {/* Sidebar */}
        <nav
          className={`w-16 bg-white dark:bg-slate-800 border-r border-gray-200 dark:border-slate-700 flex-col items-center py-4 gap-2 shrink-0 z-40 ${
            sidebarOpen
              ? "flex fixed inset-y-0 left-0 top-14 md:static md:flex"
              : "hidden md:flex"
          }`}
        >
          {allNavItems.map(({ to, icon: Icon, label, shortcut }) => (
            <NavLink
              key={to}
              to={to}
              end={to === "/"}
              onClick={() => setSidebarOpen(false)}
              className={({ isActive }) =>
                `flex flex-col items-center justify-center w-12 h-12 rounded-lg transition-colors group ${
                  isActive
                    ? "bg-indigo-500/20 text-indigo-400"
                    : "text-gray-500 dark:text-slate-400 hover:bg-gray-100 dark:hover:bg-slate-700 hover:text-gray-700 dark:hover:text-slate-200"
                }`
              }
              title={shortcut ? `${label} (${shortcut})` : label}
            >
              <Icon className="w-5 h-5" />
              <span className="text-[10px] mt-0.5 font-medium">{label}</span>
            </NavLink>
          ))}
          <div className="mt-auto pt-2 flex flex-col items-center gap-2">
            <button
              onClick={toggleHelp}
              className="flex items-center justify-center w-10 h-10 rounded-lg text-gray-400 dark:text-slate-500 hover:bg-gray-100 dark:hover:bg-slate-700 hover:text-gray-600 dark:hover:text-slate-300 transition-colors"
              title="Keyboard shortcuts (?)"
            >
              <Keyboard className="w-4 h-4" />
            </button>
            <p className="text-[8px] text-gray-400 dark:text-slate-600 text-center leading-tight px-1">
              Not investment advice
            </p>
          </div>
        </nav>

        {/* Main content */}
        <main className="flex-1 overflow-auto w-full">
          <Outlet />
        </main>
      </div>

      {/* Keyboard shortcuts help overlay */}
      {showHelp && <ShortcutsHelp onClose={closeHelp} />}
      <OnboardingTour />
    </div>
  );
}
