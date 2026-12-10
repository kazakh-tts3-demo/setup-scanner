import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { CandlestickChart, AlertTriangle, ShieldCheck } from "lucide-react";
import client from "../api/client";

interface LoginProps {
  onLogin: (email: string, password: string) => Promise<unknown>;
  onRegister: (email: string, password: string) => Promise<unknown>;
}

export default function Login({ onLogin, onRegister }: LoginProps) {
  const [tab, setTab] = useState<"login" | "register">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [needs2FA, setNeeds2FA] = useState(false);
  const [tempToken, setTempToken] = useState("");
  const [totpCode, setTotpCode] = useState("");
  const navigate = useNavigate();

  useEffect(() => {
    const stored = localStorage.getItem("theme");
    if (stored === "light") {
      document.documentElement.classList.remove("dark");
    } else {
      document.documentElement.classList.add("dark");
    }
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);

    try {
      if (tab === "login") {
        const result = await onLogin(email, password) as Record<string, unknown>;
        if (result && result.requires_2fa) {
          setNeeds2FA(true);
          setTempToken(result.temp_token as string);
          setLoading(false);
          return;
        }
      } else {
        await onRegister(email, password);
      }
      navigate("/");
    } catch (err: unknown) {
      const resp = err && typeof err === "object" && "response" in err
        ? (err as { response?: { data?: { detail?: string; requires_2fa?: boolean; temp_token?: string } } }).response?.data
        : undefined;
      if (resp?.requires_2fa) {
        setNeeds2FA(true);
        setTempToken(resp.temp_token || "");
        setLoading(false);
        return;
      }
      setError(resp?.detail || "Authentication failed. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  const handle2FA = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const { data } = await client.post("/auth/verify-2fa", {
        temp_token: tempToken,
        code: totpCode,
      });
      if (data.access_token) {
        localStorage.setItem("token", data.access_token);
        navigate("/");
        window.location.reload();
      }
    } catch {
      setError("Invalid 2FA code. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-slate-900 flex items-center justify-center p-4">
      <div className="w-full max-w-md">
        <div className="text-center mb-8">
          <div className="inline-flex items-center justify-center w-16 h-16 rounded-2xl bg-indigo-500/20 mb-4">
            <CandlestickChart className="w-8 h-8 text-indigo-400" />
          </div>
          <h1 className="text-2xl font-bold text-gray-900 dark:text-slate-100">Setup Scanner</h1>
          <p className="text-gray-500 dark:text-slate-400 text-sm mt-1">Wyckoff Pattern Detection</p>
        </div>

        <div className="bg-white dark:bg-slate-800 rounded-lg shadow-xl border border-gray-200 dark:border-slate-700">
          {needs2FA ? (
            <div className="p-6">
              <div className="flex items-center gap-2 mb-4">
                <ShieldCheck className="w-5 h-5 text-indigo-400" />
                <h3 className="text-lg font-semibold text-gray-900 dark:text-slate-100">Two-Factor Authentication</h3>
              </div>
              <p className="text-sm text-gray-500 dark:text-slate-400 mb-4">Enter the 6-digit code from your authenticator app.</p>

              <form onSubmit={handle2FA} className="space-y-4">
                {error && (
                  <div className="flex items-center gap-2 p-3 rounded-lg bg-red-500/10 border border-red-500/30 text-red-400 text-sm">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    {error}
                  </div>
                )}
                <input
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]{6}"
                  maxLength={6}
                  required
                  value={totpCode}
                  onChange={(e) => setTotpCode(e.target.value.replace(/\D/g, ""))}
                  className="w-full bg-gray-50 dark:bg-slate-700 text-gray-900 dark:text-slate-200 text-center text-2xl tracking-[0.5em] font-mono rounded-lg px-4 py-3 border border-gray-300 dark:border-slate-600 focus:outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500"
                  placeholder="000000"
                  autoFocus
                />
                <button
                  type="submit"
                  disabled={loading || totpCode.length !== 6}
                  className="w-full bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 disabled:cursor-not-allowed text-white font-medium py-2.5 rounded-lg transition-colors text-sm"
                >
                  {loading ? "Verifying..." : "Verify Code"}
                </button>
                <button
                  type="button"
                  onClick={() => { setNeeds2FA(false); setTotpCode(""); setError(""); }}
                  className="w-full text-sm text-gray-500 dark:text-slate-400 hover:text-gray-700 dark:hover:text-slate-200 transition-colors"
                >
                  Back to Login
                </button>
              </form>
            </div>
          ) : (
            <>
              <div className="flex border-b border-gray-200 dark:border-slate-700">
                <button
                  onClick={() => setTab("login")}
                  className={`flex-1 py-3 text-sm font-medium transition-colors ${
                    tab === "login" ? "text-indigo-400 border-b-2 border-indigo-400" : "text-gray-500 dark:text-slate-400 hover:text-gray-700 dark:hover:text-slate-300"
                  }`}
                >Sign In</button>
                <button
                  onClick={() => setTab("register")}
                  className={`flex-1 py-3 text-sm font-medium transition-colors ${
                    tab === "register" ? "text-indigo-400 border-b-2 border-indigo-400" : "text-gray-500 dark:text-slate-400 hover:text-gray-700 dark:hover:text-slate-300"
                  }`}
                >Register</button>
              </div>

              <form onSubmit={handleSubmit} className="p-6 space-y-4">
                {error && (
                  <div className="flex items-center gap-2 p-3 rounded-lg bg-red-500/10 border border-red-500/30 text-red-400 text-sm">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    {error}
                  </div>
                )}
                <div>
                  <label className="block text-sm font-medium text-gray-700 dark:text-slate-300 mb-1.5">Email</label>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                    className="w-full bg-gray-50 dark:bg-slate-700 text-gray-900 dark:text-slate-200 text-sm rounded-lg px-4 py-2.5 border border-gray-300 dark:border-slate-600 focus:outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 placeholder:text-gray-400 dark:placeholder:text-slate-500"
                    placeholder="trader@example.com"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 dark:text-slate-300 mb-1.5">Password</label>
                  <input
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                    minLength={6}
                    className="w-full bg-gray-50 dark:bg-slate-700 text-gray-900 dark:text-slate-200 text-sm rounded-lg px-4 py-2.5 border border-gray-300 dark:border-slate-600 focus:outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 placeholder:text-gray-400 dark:placeholder:text-slate-500"
                    placeholder="Min. 6 characters"
                  />
                </div>
                <button
                  type="submit"
                  disabled={loading}
                  className="w-full bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 disabled:cursor-not-allowed text-white font-medium py-2.5 rounded-lg transition-colors text-sm"
                >
                  {loading ? "Please wait..." : tab === "login" ? "Sign In" : "Create Account"}
                </button>
              </form>
            </>
          )}
        </div>

        <p className="text-center text-gray-400 dark:text-slate-500 text-xs mt-6">
          Wyckoff Method Setup Detection & Trade Management
        </p>
        <p className="text-center text-gray-400 dark:text-slate-500 text-xs mt-4">
          Not investment advice. Historical results do not guarantee future performance.
        </p>
      </div>
    </div>
  );
}
