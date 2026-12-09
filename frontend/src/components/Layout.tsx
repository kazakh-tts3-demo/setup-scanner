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
  Settings,
} from "lucide-react";
import Navbar from "./Navbar";

interface LayoutProps {
  onLogout: () => void;
  userEmail?: string;
}

const navItems = [
  { to: "/", icon: Home, label: "Dashboard" },
  { to: "/screener", icon: LayoutGrid, label: "Screener" },
  { to: "/chart", icon: CandlestickChart, label: "Chart" },
  { to: "/journal", icon: BookOpen, label: "Journal" },
  { to: "/watchlists", icon: List, label: "Watchlists" },
  { to: "/backtest", icon: FlaskConical, label: "Backtest" },
  { to: "/news", icon: Newspaper, label: "News" },
  { to: "/earnings", icon: Calendar, label: "Earnings" },
  { to: "/alerts", icon: Bell, label: "Alerts" },
  { to: "/sectors", icon: BarChart3, label: "Sectors" },
  { to: "/reference", icon: Link, label: "Reference" },
  { to: "/settings", icon: Settings, label: "Settings" },
];

export default function Layout({ onLogout, userEmail }: LayoutProps) {
  return (
    <div className="h-screen flex flex-col bg-slate-900 text-slate-100">
      <Navbar onLogout={onLogout} userEmail={userEmail} />

      <div className="flex flex-1 overflow-hidden">
        {/* Sidebar */}
        <nav className="w-16 bg-slate-800 border-r border-slate-700 flex flex-col items-center py-4 gap-2 shrink-0">
          {navItems.map(({ to, icon: Icon, label }) => (
            <NavLink
              key={to}
              to={to}
              end={to === "/"}
              className={({ isActive }) =>
                `flex flex-col items-center justify-center w-12 h-12 rounded-lg transition-colors group ${
                  isActive
                    ? "bg-indigo-500/20 text-indigo-400"
                    : "text-slate-400 hover:bg-slate-700 hover:text-slate-200"
                }`
              }
              title={label}
            >
              <Icon className="w-5 h-5" />
              <span className="text-[10px] mt-0.5 font-medium">{label}</span>
            </NavLink>
          ))}
          <div className="mt-auto pt-2">
            <p className="text-[8px] text-slate-600 text-center leading-tight px-1">
              Not investment advice
            </p>
          </div>
        </nav>

        {/* Main content */}
        <main className="flex-1 overflow-auto">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
