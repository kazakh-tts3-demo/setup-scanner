import { lazy, Suspense } from "react";
import { Routes, Route, Navigate } from "react-router-dom";
import { useAuth } from "./hooks/useAuth";
import Layout from "./components/Layout";
import { Loader2 } from "lucide-react";

const Login = lazy(() => import("./pages/Login"));
const Dashboard = lazy(() => import("./pages/Dashboard"));
const Screener = lazy(() => import("./pages/Screener"));
const Chart = lazy(() => import("./pages/Chart"));
const Sectors = lazy(() => import("./pages/Sectors"));
const Journal = lazy(() => import("./pages/Journal"));
const Watchlists = lazy(() => import("./pages/Watchlists"));
const Backtest = lazy(() => import("./pages/Backtest"));
const News = lazy(() => import("./pages/News"));
const Earnings = lazy(() => import("./pages/Earnings"));
const Alerts = lazy(() => import("./pages/Alerts"));
const Reference = lazy(() => import("./pages/Reference"));
const PatternStats = lazy(() => import("./pages/PatternStats"));
const Compare = lazy(() => import("./pages/Compare"));
const Risk = lazy(() => import("./pages/Risk"));
const PriceAlerts = lazy(() => import("./pages/PriceAlerts"));
const Calendar = lazy(() => import("./pages/Calendar"));
const Correlation = lazy(() => import("./pages/Correlation"));
const MultiChart = lazy(() => import("./pages/MultiChart"));
const AuditLog = lazy(() => import("./pages/AuditLog"));
const Sessions = lazy(() => import("./pages/Sessions"));
const Attribution = lazy(() => import("./pages/Attribution"));
const DataQuality = lazy(() => import("./pages/DataQuality"));
const Notes = lazy(() => import("./pages/Notes"));
const Goals = lazy(() => import("./pages/Goals"));
const Heatmap = lazy(() => import("./pages/Heatmap"));
const EconCalendar = lazy(() => import("./pages/EconCalendar"));
const Admin = lazy(() => import("./pages/Admin"));
const Settings = lazy(() => import("./pages/Settings"));

function LoadingSpinner() {
  return (
    <div className="h-full flex items-center justify-center">
      <Loader2 className="w-6 h-6 animate-spin text-indigo-400" />
    </div>
  );
}

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { isAuthenticated } = useAuth();
  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }
  return <>{children}</>;
}

export default function App() {
  const { login, register, logout, isAuthenticated, user } = useAuth();

  return (
    <Suspense fallback={<LoadingSpinner />}>
      <Routes>
        <Route
          path="/login"
          element={
            isAuthenticated ? (
              <Navigate to="/" replace />
            ) : (
              <Login onLogin={login} onRegister={register} />
            )
          }
        />

        <Route
          element={
            <ProtectedRoute>
              <Layout onLogout={logout} userEmail={user?.email} />
            </ProtectedRoute>
          }
        >
          <Route path="/" element={<Dashboard />} />
          <Route path="/screener" element={<Screener />} />
          <Route path="/chart" element={<Screener />} />
          <Route path="/chart/:symbol" element={<Chart />} />
          <Route path="/journal" element={<Journal />} />
          <Route path="/watchlists" element={<Watchlists />} />
          <Route path="/backtest" element={<Backtest />} />
          <Route path="/news" element={<News />} />
          <Route path="/earnings" element={<Earnings />} />
          <Route path="/alerts" element={<Alerts />} />
          <Route path="/sectors" element={<Sectors />} />
          <Route path="/reference" element={<Reference />} />
          <Route path="/pattern-stats" element={<PatternStats />} />
          <Route path="/compare" element={<Compare />} />
          <Route path="/risk" element={<Risk />} />
          <Route path="/price-alerts" element={<PriceAlerts />} />
          <Route path="/calendar" element={<Calendar />} />
          <Route path="/correlation" element={<Correlation />} />
          <Route path="/multi-chart" element={<MultiChart />} />
          <Route path="/audit-log" element={<AuditLog />} />
          <Route path="/sessions" element={<Sessions />} />
          <Route path="/attribution" element={<Attribution />} />
          <Route path="/data-quality" element={<DataQuality />} />
          <Route path="/notes" element={<Notes />} />
          <Route path="/goals" element={<Goals />} />
          <Route path="/heatmap" element={<Heatmap />} />
          <Route path="/econ-calendar" element={<EconCalendar />} />
          <Route path="/admin" element={<Admin />} />
          <Route path="/settings" element={<Settings />} />
        </Route>

        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Suspense>
  );
}
