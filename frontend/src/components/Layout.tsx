import { useState } from "react";
import { NavLink, Outlet } from "react-router-dom";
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
} from "lucide-react";
import Navbar from "./Navbar";
import ShortcutsHelp from "./ShortcutsHelp";
import OnboardingTour from "./OnboardingTour";
import { useTheme } from "../hooks/useTheme";
import { useKeyboardShortcuts } from "../hooks/useKeyboardShortcuts";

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
  { to: "/data-quality", icon: ShieldAlert, label: "Quality" },
  { to: "/audit-log", icon: FileText, label: "Audit" },
  { to: "/sessions", icon: Monitor, label: "Sessions" },
  { to: "/settings", icon: Settings, label: "Settings" },
];

export default function Layout({ onLogout, userEmail }: LayoutProps) {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const { theme, toggleTheme } = useTheme();
  const { showHelp, closeHelp, toggleHelp } = useKeyboardShortcuts();

  return (
    <div className="h-screen flex flex-col bg-gray-50 dark:bg-slate-900 text-gray-900 dark:text-slate-100">
      <Navbar
        onLogout={onLogout}
        userEmail={userEmail}
        onToggleSidebar={() => setSidebarOpen((prev) => !prev)}
        theme={theme}
        onToggleTheme={toggleTheme}
      />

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
          {navItems.map(({ to, icon: Icon, label, shortcut }) => (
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
