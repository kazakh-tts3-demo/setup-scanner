import { Routes, Route, Navigate } from "react-router-dom";
import { useAuth } from "./hooks/useAuth";
import Layout from "./components/Layout";
import Login from "./pages/Login";
import Dashboard from "./pages/Dashboard";
import Screener from "./pages/Screener";
import Chart from "./pages/Chart";
import Sectors from "./pages/Sectors";
import Journal from "./pages/Journal";
import Watchlists from "./pages/Watchlists";
import Backtest from "./pages/Backtest";
import News from "./pages/News";
import Earnings from "./pages/Earnings";
import Alerts from "./pages/Alerts";
import Reference from "./pages/Reference";
import Settings from "./pages/Settings";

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
        <Route path="/settings" element={<Settings />} />
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
