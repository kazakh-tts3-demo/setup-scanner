import { useState, useEffect, useRef } from "react";
import { Upload, Trash2, Save, Key, Database, Loader2, X, Download, Calendar, SlidersHorizontal, ShieldCheck, Monitor, CheckCircle } from "lucide-react";
import client, { getErrorMessage } from "../api/client";
import type { User } from "../api/types";
import { useToast } from "../components/Toast";

interface ImportResult {
  symbols: number;
  inserted: number;
  updated: number;
}

export default function Settings() {
  /* ── Account Settings ── */
  const [accountSize, setAccountSize] = useState("");
  const [riskPercent, setRiskPercent] = useState("");
  const [savingSettings, setSavingSettings] = useState(false);
  const [settingsMsg, setSettingsMsg] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  /* ── Password ── */
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [savingPassword, setSavingPassword] = useState(false);
  const [passwordMsg, setPasswordMsg] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  /* ── Data Management ── */
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [importResult, setImportResult] = useState<ImportResult | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [symbols, setSymbols] = useState<string[]>([]);
  const [loadingSymbols, setLoadingSymbols] = useState(true);

  /* ── Fetch from Provider ── */
  const [fetchProvider, setFetchProvider] = useState<"massive" | "ccxt">("massive");
  const [fetchSymbol, setFetchSymbol] = useState("");
  const [fetchStart, setFetchStart] = useState("");
  const [fetchEnd, setFetchEnd] = useState("");
  const [fetchExchange, setFetchExchange] = useState("");
  const [fetching, setFetching] = useState(false);
  const [fetchMsg, setFetchMsg] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  /* ── Fetch Session ── */
  const [sessionDate, setSessionDate] = useState("");
  const [fetchingSession, setFetchingSession] = useState(false);
  const [sessionMsg, setSessionMsg] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  /* ── Scan Configuration ── */
  const [scanLookback, setScanLookback] = useState(() => localStorage.getItem("scan_lookback") || "120");
  const [scanVolumeFactor, setScanVolumeFactor] = useState(() => localStorage.getItem("scan_volume_factor") || "1.5");
  const [scanAtrMultiple, setScanAtrMultiple] = useState(() => localStorage.getItem("scan_atr_multiple") || "2.0");
  const [scanSaved, setScanSaved] = useState(false);

  /* ── Two-Factor Auth ── */
  const [totpEnabled, setTotpEnabled] = useState(false);
  const [totpSecret, setTotpSecret] = useState("");
  const [totpUri, setTotpUri] = useState("");
  const [totpCode, setTotpCode] = useState("");
  const [totpMsg, setTotpMsg] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [settingUp2FA, setSettingUp2FA] = useState(false);

  /* ── Sessions ── */
  const [sessionCount, setSessionCount] = useState(0);

  /* ── Data Quality ── */
  const [dqSymbol, setDqSymbol] = useState("");
  const [dqLoading, setDqLoading] = useState(false);
  const [dqReport, setDqReport] = useState<{ total_bars: number; score: number; issues: { issue_type: string; description: string; severity: string }[] } | null>(null);

  const { showToast } = useToast();

  /* ── Fetch user settings ── */
  useEffect(() => {
    const fetchUser = async () => {
      try {
        const { data } = await client.get<User & { totp_enabled?: boolean }>("/auth/me");
        setAccountSize(data.account_size.toString());
        setRiskPercent(data.risk_percent.toString());
        setTotpEnabled(!!data.totp_enabled);
      } catch {
        // Keep empty
      }
    };
    fetchUser();
    client.get("/sessions").then(({ data }) => setSessionCount(Array.isArray(data) ? data.length : 0)).catch(() => {});
  }, []);

  /* ── Fetch symbols ── */
  const fetchSymbols = async () => {
    setLoadingSymbols(true);
    try {
      const { data } = await client.get<string[]>("/data/symbols");
      setSymbols(data);
    } catch {
      setSymbols([]);
    } finally {
      setLoadingSymbols(false);
    }
  };

  useEffect(() => {
    fetchSymbols();
  }, []);

  /* ── Handlers ── */
  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);
    setSettingsMsg(null);
    try {
      await client.put("/auth/settings", {
        account_size: parseFloat(accountSize),
        risk_percent: parseFloat(riskPercent),
      });
      setSettingsMsg({ type: "success", text: "Settings saved successfully." });
    } catch {
      setSettingsMsg({
        type: "error",
        text: "Failed to save settings. Please try again.",
      });
    } finally {
      setSavingSettings(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordMsg(null);

    if (newPassword !== confirmPassword) {
      setPasswordMsg({ type: "error", text: "New passwords do not match." });
      return;
    }
    if (newPassword.length < 6) {
      setPasswordMsg({
        type: "error",
        text: "New password must be at least 6 characters.",
      });
      return;
    }

    setSavingPassword(true);
    try {
      await client.put("/auth/password", {
        current_password: currentPassword,
        new_password: newPassword,
      });
      setPasswordMsg({
        type: "success",
        text: "Password changed successfully.",
      });
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
    } catch {
      setPasswordMsg({
        type: "error",
        text: "Failed to change password. Check your current password.",
      });
    } finally {
      setSavingPassword(false);
    }
  };

  const handleUploadCSV = async () => {
    const file = fileInputRef.current?.files?.[0];
    if (!file) return;

    setUploading(true);
    setImportResult(null);
    setImportError(null);

    const formData = new FormData();
    formData.append("file", file);

    try {
      const { data } = await client.post<ImportResult>(
        "/data/import-csv",
        formData,
        { headers: { "Content-Type": "multipart/form-data" } }
      );
      setImportResult(data);
      fetchSymbols();
    } catch {
      setImportError("Failed to import CSV. Check the file format.");
    } finally {
      setUploading(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
    }
  };

  const handleDeleteSymbol = async (symbol: string) => {
    try {
      await client.delete(`/data/bars/${symbol}`);
      fetchSymbols();
    } catch {
      // Handle silently
    }
  };

  const handleFetchHistory = async (e: React.FormEvent) => {
    e.preventDefault();
    setFetching(true);
    setFetchMsg(null);
    try {
      const payload: Record<string, unknown> = {
        provider: fetchProvider,
        symbol: fetchSymbol.trim(),
        start: fetchStart,
        end: fetchEnd,
      };
      if (fetchProvider === "ccxt" && fetchExchange.trim()) {
        payload.exchange = fetchExchange.trim();
      }
      const { data } = await client.post<ImportResult>(
        "/data/fetch-history",
        payload
      );
      setFetchMsg({
        type: "success",
        text: `Fetched ${data.inserted} bars inserted, ${data.updated} updated`,
      });
      fetchSymbols();
    } catch (err) {
      setFetchMsg({ type: "error", text: getErrorMessage(err) });
    } finally {
      setFetching(false);
    }
  };

  const handleFetchSession = async (e: React.FormEvent) => {
    e.preventDefault();
    setFetchingSession(true);
    setSessionMsg(null);
    try {
      const { data } = await client.post<ImportResult>(
        "/data/fetch-session",
        { session: sessionDate }
      );
      setSessionMsg({
        type: "success",
        text: `Fetched ${data.inserted} bars inserted, ${data.updated} updated for ${data.symbols} symbols`,
      });
      fetchSymbols();
    } catch (err) {
      setSessionMsg({ type: "error", text: getErrorMessage(err) });
    } finally {
      setFetchingSession(false);
    }
  };

  return (
    <div className="p-6 h-full overflow-auto">
      <div className="max-w-3xl mx-auto space-y-6">
        {/* Page Header */}
        <div>
          <h2 className="text-xl font-semibold text-slate-100">Settings</h2>
          <p className="text-sm text-slate-400">
            Manage your account and data
          </p>
        </div>

        {/* ═══ Account Settings ═══ */}
        <div className="bg-slate-800 rounded-lg border border-slate-700 p-6">
          <div className="flex items-center gap-2 mb-4">
            <Save className="w-5 h-5 text-indigo-400" />
            <h3 className="text-lg font-semibold text-slate-100">
              Account Settings
            </h3>
          </div>

          <form onSubmit={handleSaveSettings} className="space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1">
                  Account Size ($)
                </label>
                <input
                  type="number"
                  step="any"
                  required
                  value={accountSize}
                  onChange={(e) => setAccountSize(e.target.value)}
                  className="w-full bg-slate-700 text-slate-200 text-sm rounded-lg px-3 py-2 border border-slate-600 focus:outline-none focus:border-indigo-500"
                  placeholder="100000"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1">
                  Risk per Trade (%)
                </label>
                <input
                  type="number"
                  step="any"
                  required
                  value={riskPercent}
                  onChange={(e) => setRiskPercent(e.target.value)}
                  className="w-full bg-slate-700 text-slate-200 text-sm rounded-lg px-3 py-2 border border-slate-600 focus:outline-none focus:border-indigo-500"
                  placeholder="1.0"
                />
              </div>
            </div>

            {settingsMsg && (
              <p
                className={`text-sm ${
                  settingsMsg.type === "success"
                    ? "text-emerald-400"
                    : "text-red-400"
                }`}
              >
                {settingsMsg.text}
              </p>
            )}

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={savingSettings}
                className="flex items-center gap-2 px-4 py-2 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 rounded-lg text-sm font-medium text-white transition-colors"
              >
                <Save className="w-4 h-4" />
                {savingSettings ? "Saving..." : "Save Settings"}
              </button>
            </div>
          </form>
        </div>

        {/* ═══ Change Password ═══ */}
        <div className="bg-slate-800 rounded-lg border border-slate-700 p-6">
          <div className="flex items-center gap-2 mb-4">
            <Key className="w-5 h-5 text-indigo-400" />
            <h3 className="text-lg font-semibold text-slate-100">
              Change Password
            </h3>
          </div>

          <form onSubmit={handleChangePassword} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1">
                Current Password
              </label>
              <input
                type="password"
                required
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                className="w-full bg-slate-700 text-slate-200 text-sm rounded-lg px-3 py-2 border border-slate-600 focus:outline-none focus:border-indigo-500"
              />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1">
                  New Password
                </label>
                <input
                  type="password"
                  required
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="w-full bg-slate-700 text-slate-200 text-sm rounded-lg px-3 py-2 border border-slate-600 focus:outline-none focus:border-indigo-500"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1">
                  Confirm New Password
                </label>
                <input
                  type="password"
                  required
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="w-full bg-slate-700 text-slate-200 text-sm rounded-lg px-3 py-2 border border-slate-600 focus:outline-none focus:border-indigo-500"
                />
              </div>
            </div>

            {passwordMsg && (
              <p
                className={`text-sm ${
                  passwordMsg.type === "success"
                    ? "text-emerald-400"
                    : "text-red-400"
                }`}
              >
                {passwordMsg.text}
              </p>
            )}

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={savingPassword}
                className="flex items-center gap-2 px-4 py-2 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 rounded-lg text-sm font-medium text-white transition-colors"
              >
                <Key className="w-4 h-4" />
                {savingPassword ? "Saving..." : "Change Password"}
              </button>
            </div>
          </form>
        </div>

        {/* ═══ Data Management ═══ */}
        <div className="bg-slate-800 rounded-lg border border-slate-700 p-6">
          <div className="flex items-center gap-2 mb-4">
            <Database className="w-5 h-5 text-indigo-400" />
            <h3 className="text-lg font-semibold text-slate-100">
              Data Management
            </h3>
          </div>

          {/* CSV Upload */}
          <div className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1">
                Import CSV Data
              </label>
              <div className="flex items-center gap-3">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".csv"
                  className="flex-1 text-sm text-slate-400 file:mr-3 file:py-2 file:px-4 file:rounded-lg file:border-0 file:text-sm file:font-medium file:bg-slate-700 file:text-slate-200 hover:file:bg-slate-600 file:cursor-pointer file:transition-colors"
                />
                <button
                  onClick={handleUploadCSV}
                  disabled={uploading}
                  className="flex items-center gap-2 px-4 py-2 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 rounded-lg text-sm font-medium text-white transition-colors shrink-0"
                >
                  {uploading ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Upload className="w-4 h-4" />
                  )}
                  {uploading ? "Uploading..." : "Upload"}
                </button>
              </div>
            </div>

            {importResult && (
              <div className="bg-emerald-400/10 border border-emerald-400/30 rounded-lg p-3">
                <p className="text-sm text-emerald-400">
                  Imported {importResult.symbols} symbols, {importResult.inserted}{" "}
                  bars inserted, {importResult.updated} updated
                </p>
              </div>
            )}

            {importError && (
              <div className="bg-red-400/10 border border-red-400/30 rounded-lg p-3">
                <p className="text-sm text-red-400">{importError}</p>
              </div>
            )}

            {/* Imported Symbols */}
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-2">
                Imported Symbols
              </label>

              {loadingSymbols ? (
                <div className="flex items-center gap-2 text-slate-400 text-sm py-4">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Loading symbols...
                </div>
              ) : symbols.length === 0 ? (
                <p className="text-sm text-slate-500 py-4">
                  No symbols imported yet. Upload a CSV to get started.
                </p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {symbols.map((symbol) => (
                    <div
                      key={symbol}
                      className="flex items-center gap-1.5 bg-slate-700 rounded-lg px-3 py-1.5 text-sm"
                    >
                      <span className="font-mono font-medium text-slate-200">
                        {symbol}
                      </span>
                      <button
                        onClick={() => handleDeleteSymbol(symbol)}
                        className="p-0.5 rounded hover:bg-red-500/20 text-slate-400 hover:text-red-400 transition-colors"
                        title={`Delete ${symbol}`}
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* ═══ Fetch from Provider ═══ */}
        <div className="bg-slate-800 rounded-lg border border-slate-700 p-6">
          <div className="flex items-center gap-2 mb-4">
            <Download className="w-5 h-5 text-indigo-400" />
            <h3 className="text-lg font-semibold text-slate-100">
              Fetch from Provider
            </h3>
          </div>

          <form onSubmit={handleFetchHistory} className="space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1">
                  Provider
                </label>
                <select
                  value={fetchProvider}
                  onChange={(e) =>
                    setFetchProvider(e.target.value as "massive" | "ccxt")
                  }
                  className="w-full bg-slate-700 text-slate-200 text-sm rounded-lg px-3 py-2 border border-slate-600 focus:outline-none focus:border-indigo-500"
                >
                  <option value="massive">Massive</option>
                  <option value="ccxt">CCXT</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1">
                  Symbol
                </label>
                <input
                  type="text"
                  required
                  value={fetchSymbol}
                  onChange={(e) => setFetchSymbol(e.target.value)}
                  className="w-full bg-slate-700 text-slate-200 text-sm rounded-lg px-3 py-2 border border-slate-600 focus:outline-none focus:border-indigo-500"
                  placeholder={
                    fetchProvider === "ccxt" ? "BTC/USDT" : "AAPL"
                  }
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1">
                  Start Date
                </label>
                <input
                  type="date"
                  required
                  value={fetchStart}
                  onChange={(e) => setFetchStart(e.target.value)}
                  className="w-full bg-slate-700 text-slate-200 text-sm rounded-lg px-3 py-2 border border-slate-600 focus:outline-none focus:border-indigo-500"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1">
                  End Date
                </label>
                <input
                  type="date"
                  required
                  value={fetchEnd}
                  onChange={(e) => setFetchEnd(e.target.value)}
                  className="w-full bg-slate-700 text-slate-200 text-sm rounded-lg px-3 py-2 border border-slate-600 focus:outline-none focus:border-indigo-500"
                />
              </div>
            </div>

            {fetchProvider === "ccxt" && (
              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1">
                  Exchange
                </label>
                <input
                  type="text"
                  required
                  value={fetchExchange}
                  onChange={(e) => setFetchExchange(e.target.value)}
                  className="w-full bg-slate-700 text-slate-200 text-sm rounded-lg px-3 py-2 border border-slate-600 focus:outline-none focus:border-indigo-500"
                  placeholder="e.g. binance"
                />
              </div>
            )}

            {fetchMsg && (
              <p
                className={`text-sm ${
                  fetchMsg.type === "success"
                    ? "text-emerald-400"
                    : "text-red-400"
                }`}
              >
                {fetchMsg.text}
              </p>
            )}

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={fetching}
                className="flex items-center gap-2 px-4 py-2 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 rounded-lg text-sm font-medium text-white transition-colors"
              >
                {fetching ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Download className="w-4 h-4" />
                )}
                {fetching ? "Fetching..." : "Fetch"}
              </button>
            </div>
          </form>
        </div>

        {/* ═══ Fetch Session ═══ */}
        <div className="bg-slate-800 rounded-lg border border-slate-700 p-6">
          <div className="flex items-center gap-2 mb-4">
            <Calendar className="w-5 h-5 text-indigo-400" />
            <h3 className="text-lg font-semibold text-slate-100">
              Fetch Session (Massive)
            </h3>
          </div>

          <form onSubmit={handleFetchSession} className="space-y-4">
            <div className="max-w-xs">
              <label className="block text-xs font-medium text-slate-400 mb-1">
                Session Date
              </label>
              <input
                type="date"
                required
                value={sessionDate}
                onChange={(e) => setSessionDate(e.target.value)}
                className="w-full bg-slate-700 text-slate-200 text-sm rounded-lg px-3 py-2 border border-slate-600 focus:outline-none focus:border-indigo-500"
              />
              <p className="text-xs text-slate-500 mt-1">
                Fetches all US equity bars for the given trading date
              </p>
            </div>

            {sessionMsg && (
              <p
                className={`text-sm ${
                  sessionMsg.type === "success"
                    ? "text-emerald-400"
                    : "text-red-400"
                }`}
              >
                {sessionMsg.text}
              </p>
            )}

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={fetchingSession}
                className="flex items-center gap-2 px-4 py-2 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 rounded-lg text-sm font-medium text-white transition-colors"
              >
                {fetchingSession ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Calendar className="w-4 h-4" />
                )}
                {fetchingSession ? "Fetching..." : "Fetch Session"}
              </button>
            </div>
          </form>
        </div>

        {/* ═══ Two-Factor Authentication ═══ */}
        <div className="bg-slate-800 rounded-lg border border-slate-700 p-6">
          <div className="flex items-center gap-2 mb-4">
            <ShieldCheck className="w-5 h-5 text-indigo-400" />
            <h3 className="text-lg font-semibold text-slate-100">Two-Factor Authentication</h3>
          </div>

          {totpEnabled ? (
            <div className="space-y-3">
              <div className="flex items-center gap-2 text-emerald-400">
                <CheckCircle className="w-4 h-4" />
                <span className="text-sm font-medium">2FA is enabled</span>
              </div>
              <button
                onClick={async () => {
                  try {
                    await client.delete("/auth/totp");
                    setTotpEnabled(false);
                    setTotpMsg({ type: "success", text: "2FA disabled" });
                  } catch {
                    setTotpMsg({ type: "error", text: "Failed to disable 2FA" });
                  }
                }}
                className="px-4 py-2 bg-red-600 hover:bg-red-500 rounded-lg text-sm font-medium text-white transition-colors"
              >
                Disable 2FA
              </button>
            </div>
          ) : settingUp2FA && totpSecret ? (
            <div className="space-y-4">
              <p className="text-sm text-slate-300">Add this secret to your authenticator app:</p>
              <code className="block bg-slate-700 rounded-lg px-4 py-3 text-sm font-mono text-indigo-300 break-all select-all">
                {totpSecret}
              </code>
              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1">Verification Code</label>
                <div className="flex gap-3">
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    value={totpCode}
                    onChange={(e) => setTotpCode(e.target.value.replace(/\D/g, ""))}
                    className="w-40 bg-slate-700 text-slate-200 text-sm rounded-lg px-3 py-2 border border-slate-600 focus:outline-none focus:border-indigo-500 font-mono tracking-widest text-center"
                    placeholder="000000"
                  />
                  <button
                    onClick={async () => {
                      try {
                        const { data } = await client.post("/auth/totp/verify", { code: totpCode });
                        if (data.valid) {
                          setTotpEnabled(true);
                          setSettingUp2FA(false);
                          setTotpMsg({ type: "success", text: "2FA enabled successfully!" });
                        } else {
                          setTotpMsg({ type: "error", text: "Invalid code" });
                        }
                      } catch {
                        setTotpMsg({ type: "error", text: "Verification failed" });
                      }
                    }}
                    disabled={totpCode.length !== 6}
                    className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 rounded-lg text-sm font-medium text-white transition-colors"
                  >
                    Verify & Enable
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <button
              onClick={async () => {
                try {
                  const { data } = await client.post("/auth/totp/setup");
                  setTotpSecret(data.secret);
                  setTotpUri(data.provisioning_uri);
                  setSettingUp2FA(true);
                } catch {
                  setTotpMsg({ type: "error", text: "Failed to set up 2FA" });
                }
              }}
              className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 rounded-lg text-sm font-medium text-white transition-colors"
            >
              Enable 2FA
            </button>
          )}

          {totpMsg && (
            <p className={`text-sm mt-3 ${totpMsg.type === "success" ? "text-emerald-400" : "text-red-400"}`}>
              {totpMsg.text}
            </p>
          )}
        </div>

        {/* ═══ Active Sessions ═══ */}
        <div className="bg-slate-800 rounded-lg border border-slate-700 p-6">
          <div className="flex items-center gap-2 mb-4">
            <Monitor className="w-5 h-5 text-indigo-400" />
            <h3 className="text-lg font-semibold text-slate-100">Active Sessions</h3>
          </div>
          <p className="text-sm text-slate-300">
            You have <span className="font-medium text-indigo-400">{sessionCount}</span> active session(s).
          </p>
          <a href="/sessions" className="inline-block mt-3 text-sm text-indigo-400 hover:text-indigo-300 transition-colors">
            Manage Sessions &rarr;
          </a>
        </div>

        {/* ═══ Data Quality Checker ═══ */}
        <div className="bg-slate-800 rounded-lg border border-slate-700 p-6">
          <div className="flex items-center gap-2 mb-4">
            <CheckCircle className="w-5 h-5 text-indigo-400" />
            <h3 className="text-lg font-semibold text-slate-100">Data Quality Checker</h3>
          </div>

          <div className="flex items-end gap-3 mb-4">
            <div className="flex-1">
              <label className="block text-xs font-medium text-slate-400 mb-1">Symbol</label>
              <select
                value={dqSymbol}
                onChange={(e) => setDqSymbol(e.target.value)}
                className="w-full bg-slate-700 text-slate-200 text-sm rounded-lg px-3 py-2 border border-slate-600 focus:outline-none focus:border-indigo-500"
              >
                <option value="">Select symbol...</option>
                {symbols.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </div>
            <button
              onClick={async () => {
                if (!dqSymbol) return;
                setDqLoading(true);
                setDqReport(null);
                try {
                  const { data } = await client.get(`/data-quality/${dqSymbol}`);
                  setDqReport(data);
                } catch {
                  setDqReport(null);
                } finally {
                  setDqLoading(false);
                }
              }}
              disabled={!dqSymbol || dqLoading}
              className="flex items-center gap-2 px-4 py-2 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 rounded-lg text-sm font-medium text-white transition-colors shrink-0"
            >
              {dqLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle className="w-4 h-4" />}
              Check Quality
            </button>
          </div>

          {dqReport && (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-4">
                <div className="bg-slate-700/50 rounded-lg p-3">
                  <p className="text-xs text-slate-400">Total Bars</p>
                  <p className="text-lg font-bold text-slate-200">{dqReport.total_bars}</p>
                </div>
                <div className="bg-slate-700/50 rounded-lg p-3">
                  <p className="text-xs text-slate-400">Quality Score</p>
                  <p className={`text-lg font-bold ${dqReport.score >= 80 ? "text-emerald-400" : dqReport.score >= 50 ? "text-amber-400" : "text-red-400"}`}>
                    {dqReport.score}/100
                  </p>
                </div>
              </div>
              {dqReport.issues.length > 0 && (
                <div>
                  <p className="text-xs font-medium text-slate-400 mb-2">Issues Found</p>
                  <div className="space-y-1">
                    {dqReport.issues.map((issue, i) => (
                      <div key={i} className={`text-xs px-3 py-2 rounded ${issue.severity === "error" ? "bg-red-500/10 text-red-400" : "bg-amber-500/10 text-amber-400"}`}>
                        {issue.description}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* ═══ Scan Configuration ═══ */}
        <div className="bg-slate-800 rounded-lg border border-slate-700 p-6">
          <div className="flex items-center gap-2 mb-4">
            <SlidersHorizontal className="w-5 h-5 text-indigo-400" />
            <h3 className="text-lg font-semibold text-slate-100">
              Scan Configuration
            </h3>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              localStorage.setItem("scan_lookback", scanLookback);
              localStorage.setItem("scan_volume_factor", scanVolumeFactor);
              localStorage.setItem("scan_atr_multiple", scanAtrMultiple);
              setScanSaved(true);
              setTimeout(() => setScanSaved(false), 2000);
            }}
            className="space-y-4"
          >
            <div className="grid grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1">
                  Lookback (days)
                </label>
                <input
                  type="number"
                  step="1"
                  min="30"
                  max="500"
                  required
                  value={scanLookback}
                  onChange={(e) => setScanLookback(e.target.value)}
                  className="w-full bg-slate-700 text-slate-200 text-sm rounded-lg px-3 py-2 border border-slate-600 focus:outline-none focus:border-indigo-500"
                />
                <p className="text-xs text-slate-500 mt-1">
                  How many bars to analyze
                </p>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1">
                  Volume Factor
                </label>
                <input
                  type="number"
                  step="0.1"
                  min="0.5"
                  max="10"
                  required
                  value={scanVolumeFactor}
                  onChange={(e) => setScanVolumeFactor(e.target.value)}
                  className="w-full bg-slate-700 text-slate-200 text-sm rounded-lg px-3 py-2 border border-slate-600 focus:outline-none focus:border-indigo-500"
                />
                <p className="text-xs text-slate-500 mt-1">
                  Climax volume multiplier
                </p>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1">
                  ATR Multiple
                </label>
                <input
                  type="number"
                  step="0.1"
                  min="0.5"
                  max="10"
                  required
                  value={scanAtrMultiple}
                  onChange={(e) => setScanAtrMultiple(e.target.value)}
                  className="w-full bg-slate-700 text-slate-200 text-sm rounded-lg px-3 py-2 border border-slate-600 focus:outline-none focus:border-indigo-500"
                />
                <p className="text-xs text-slate-500 mt-1">
                  Stop distance in ATR
                </p>
              </div>
            </div>

            {scanSaved && (
              <p className="text-sm text-emerald-400">
                Scan configuration saved.
              </p>
            )}

            <div className="flex justify-end">
              <button
                type="submit"
                className="flex items-center gap-2 px-4 py-2 bg-indigo-600 hover:bg-indigo-500 rounded-lg text-sm font-medium text-white transition-colors"
              >
                <Save className="w-4 h-4" />
                Save Scan Config
              </button>
            </div>
          </form>
        </div>
        {/* ═══ Demo Data ═══ */}
        <div className="bg-slate-800 rounded-lg border border-slate-700 p-6">
          <div className="flex items-center gap-2 mb-4">
            <Database className="w-5 h-5 text-amber-400" />
            <h3 className="text-lg font-semibold text-slate-100">Demo Data</h3>
          </div>
          <p className="text-sm text-slate-400 mb-4">
            Populates the database with 10 symbols, ~1 year of price data, 8 setups, 10 journal trades, watchlists, price alerts, annotations, and more.
          </p>
          <button
            onClick={async () => {
              try {
                const { data } = await client.post("/seed/demo-data");
                showToast(
                  `Demo data loaded: ${data.seeded.symbols} symbols, ${data.seeded.bars} bars, ${data.seeded.setups} setups, ${data.seeded.trades} trades`,
                  "success"
                );
                fetchSymbols();
              } catch (err: unknown) {
                showToast(getErrorMessage(err), "error");
              }
            }}
            className="flex items-center gap-2 px-4 py-2 bg-amber-600 hover:bg-amber-500 rounded-lg text-sm font-medium text-white transition-colors"
          >
            <Database className="w-4 h-4" />
            Load Demo Data
          </button>
        </div>
      </div>
    </div>
  );
}
