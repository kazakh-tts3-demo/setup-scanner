import { Search, LogOut, User } from "lucide-react";
import { useNavigate } from "react-router-dom";

interface NavbarProps {
  onSearch?: (query: string) => void;
  onLogout: () => void;
  userEmail?: string;
}

export default function Navbar({ onSearch, onLogout, userEmail }: NavbarProps) {
  const navigate = useNavigate();

  return (
    <header className="h-14 bg-slate-800 border-b border-slate-700 flex items-center justify-between px-6 shrink-0">
      <div className="flex items-center gap-4">
        <h1
          className="text-lg font-semibold text-slate-100 tracking-tight cursor-pointer"
          onClick={() => navigate("/")}
        >
          Setup Scanner
        </h1>
        <span className="text-xs text-slate-500 font-mono">WYCKOFF</span>
      </div>

      <div className="flex items-center gap-4">
        {onSearch && (
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
            <input
              type="text"
              placeholder="Search symbol..."
              onChange={(e) => onSearch(e.target.value)}
              className="bg-slate-700 text-slate-200 text-sm rounded-lg pl-9 pr-4 py-1.5 w-64 placeholder:text-slate-500 border border-slate-600 focus:outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500"
            />
          </div>
        )}

        <div className="flex items-center gap-3 text-slate-400">
          {userEmail && (
            <div className="flex items-center gap-2 text-sm">
              <User className="w-4 h-4" />
              <span className="text-slate-300">{userEmail}</span>
            </div>
          )}
          <button
            onClick={onLogout}
            className="p-1.5 rounded-lg hover:bg-slate-700 transition-colors"
            title="Logout"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </div>
    </header>
  );
}
