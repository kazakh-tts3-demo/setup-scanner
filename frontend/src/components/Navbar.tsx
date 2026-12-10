import { Search, LogOut, User, Menu, Sun, Moon } from "lucide-react";
import { useNavigate } from "react-router-dom";

interface NavbarProps {
  onSearch?: (query: string) => void;
  onLogout: () => void;
  userEmail?: string;
  onToggleSidebar?: () => void;
  theme?: "dark" | "light";
  onToggleTheme?: () => void;
}

export default function Navbar({ onSearch, onLogout, userEmail, onToggleSidebar, theme, onToggleTheme }: NavbarProps) {
  const navigate = useNavigate();

  return (
    <header className="h-14 bg-white dark:bg-slate-800 border-b border-gray-200 dark:border-slate-700 flex items-center justify-between px-4 md:px-6 shrink-0">
      <div className="flex items-center gap-3 md:gap-4">
        {onToggleSidebar && (
          <button
            onClick={onToggleSidebar}
            className="p-1.5 rounded-lg hover:bg-gray-100 dark:hover:bg-slate-700 text-gray-500 dark:text-slate-400 transition-colors md:hidden"
            title="Toggle menu"
          >
            <Menu className="w-5 h-5" />
          </button>
        )}
        <h1
          className="text-lg font-semibold text-gray-900 dark:text-slate-100 tracking-tight cursor-pointer"
          onClick={() => navigate("/")}
        >
          Setup Scanner
        </h1>
        <span className="text-xs text-gray-400 dark:text-slate-500 font-mono hidden sm:inline">WYCKOFF</span>
      </div>

      <div className="flex items-center gap-4">
        {onSearch && (
          <div className="relative hidden sm:block">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400 dark:text-slate-400" />
            <input
              type="text"
              placeholder="Search symbol..."
              onChange={(e) => onSearch(e.target.value)}
              className="bg-gray-100 dark:bg-slate-700 text-gray-900 dark:text-slate-200 text-sm rounded-lg pl-9 pr-4 py-1.5 w-64 placeholder:text-gray-400 dark:placeholder:text-slate-500 border border-gray-200 dark:border-slate-600 focus:outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500"
            />
          </div>
        )}

        <div className="flex items-center gap-3 text-gray-500 dark:text-slate-400">
          {onToggleTheme && (
            <button
              onClick={onToggleTheme}
              className="p-1.5 rounded-lg hover:bg-gray-100 dark:hover:bg-slate-700 transition-colors"
              title={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
            >
              {theme === "dark" ? (
                <Sun className="w-4 h-4" />
              ) : (
                <Moon className="w-4 h-4" />
              )}
            </button>
          )}
          {userEmail && (
            <div className="flex items-center gap-2 text-sm hidden md:flex">
              <User className="w-4 h-4" />
              <span className="text-gray-700 dark:text-slate-300">{userEmail}</span>
            </div>
          )}
          <button
            onClick={onLogout}
            className="p-1.5 rounded-lg hover:bg-gray-100 dark:hover:bg-slate-700 transition-colors"
            title="Logout"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </div>
    </header>
  );
}
