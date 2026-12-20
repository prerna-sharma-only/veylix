
import { useEffect, useState } from "react";
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  Bell,
  CheckCircle2,
  ChevronDown,
  CircleHelp,
  Clock3,
  Command,
  Gauge,
  LayoutDashboard,
  Plus,
  Radio,
  RefreshCw,
  Search,
  Settings,
  ShieldCheck,
  Server,
  Zap,
} from "lucide-react";

import AuthPage from "./components/AuthPage";
import "./App.css";

interface AuthUser {
  id: string;
  name: string;
  email: string;
}

interface DashboardMetrics {
  totalServices: number;
  activeServices: number;
  operationalServices: number;
  activeIncidents: number;
  averageUptime: number | null;
  averageResponseTime: number | null;
}

interface MonitoredService {
  id: string;
  name: string;
  url: string;
  interval_seconds: number;
  is_active: boolean;
  latest_status: string | null;
  latest_response_time_ms: number | null;
  last_checked_at: string | null;
  total_checks: number;
  up_checks: number;
  uptime_percentage: number | string | null;
  average_response_time_ms: number | null;
  status: string;
}

interface Incident {
  id: string;
  service_id: string;
  service_name: string;
  title: string;
  description: string | null;
  status: string;
  started_at: string;
  updated_at: string;
}

interface HealthCheck {
  id: string;
  service_id: string;
  service_name: string;
  status: string;
  response_time_ms: number | null;
  http_status_code: number | null;
  checked_at: string;
}

interface DashboardData {
  metrics: DashboardMetrics;
  services: MonitoredService[];
  incidents: Incident[];
  recentChecks: HealthCheck[];
}

function formatNumber(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(Number(value))) {
    return "—";
  }

  return Math.round(Number(value)).toLocaleString();
}

function formatUptime(value: number | string | null): string {
  if (value === null || value === undefined) {
    return "—";
  }

  const number = Number(value);

  return Number.isFinite(number) ? `${number.toFixed(2)}%` : "—";
}

function formatTime(date: string | null): string {
  if (!date) return "No checks yet";

  const timestamp = new Date(date).getTime();

  if (!Number.isFinite(timestamp)) return "Unknown";

  const difference = Math.max(0, Date.now() - timestamp);
  const seconds = Math.floor(difference / 1000);

  if (seconds < 60) return "Just now";

  const minutes = Math.floor(seconds / 60);

  if (minutes < 60) return `${minutes} min ago`;

  const hours = Math.floor(minutes / 60);

  if (hours < 24) return `${hours} hr ago`;

  return new Date(date).toLocaleDateString();
}

function getStatusLabel(status: string): string {
  switch (status) {
    case "UP":
      return "Operational";
    case "DOWN":
      return "Down";
    case "DEGRADED":
      return "Degraded";
    case "PAUSED":
      return "Paused";
    default:
      return "Unknown";
  }
}

function getStatusColor(status: string): string {
  switch (status) {
    case "UP":
      return "green";
    case "DOWN":
      return "red";
    case "DEGRADED":
      return "yellow";
    case "PAUSED":
      return "blue";
    default:
      return "blue";
  }
}

function Dashboard({
  user,
  onLogout,
}: {
  user: AuthUser;
  onLogout: () => void;
}) {
  const initial = user.name.charAt(0).toUpperCase();

  const [dashboard, setDashboard] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    let cancelled = false;

    async function loadDashboard() {
      setLoading(true);
      setError("");

      try {
        const token = localStorage.getItem("veylix_token");

        if (!token) {
          throw new Error("Your session has expired. Please log in again.");
        }

        const response = await fetch(
          "http://localhost:3000/api/services/dashboard",
          {
            method: "GET",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${token}`,
            },
          },
        );

        const result = await response.json();

        if (!response.ok) {
          if (response.status === 401) {
            throw new Error("Your session has expired. Please log in again.");
          }

          throw new Error(result?.message || "Unable to load dashboard data.");
        }

        if (!result.success || !result.data) {
          throw new Error("The dashboard returned an invalid response.");
        }

        if (!cancelled) {
          setDashboard(result.data as DashboardData);
        }
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof Error
              ? err.message
              : "Something went wrong while loading the dashboard.",
          );
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    loadDashboard();

    return () => {
      cancelled = true;
    };
  }, [refreshKey]);

  const metrics = dashboard?.metrics;
  const services = dashboard?.services ?? [];
  const incidents = dashboard?.incidents ?? [];
  const recentChecks = dashboard?.recentChecks ?? [];

  const chartChecks = recentChecks.slice(-36);

  const chartMaximum = Math.max(
    1000,
    ...chartChecks.map((check) => check.response_time_ms ?? 0),
  );

  const chartBars = chartChecks.map((check) => {
    const value = check.response_time_ms ?? 0;

    return Math.max(4, Math.round((value / chartMaximum) * 100));
  });

  const allOperational =
    services.length > 0 &&
    services.every((service) => service.status === "UP");

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-mark">
            <Activity size={21} />
          </div>
          <span>
            veylix<span className="brand-dot">.</span>
          </span>
        </div>

        <div className="workspace">
          <div className="workspace-avatar">{initial}</div>
          <div className="workspace-info">
            <strong>Veylix Workspace</strong>
            <span>Free plan</span>
          </div>
          <ChevronDown size={15} />
        </div>

        <div className="nav-label">WORKSPACE</div>

        <nav className="nav-menu">
          <a className="nav-item active">
            <LayoutDashboard size={18} />
            Overview
          </a>

          <a className="nav-item">
            <Server size={18} />
            Services
            <span className="nav-count">{services.length}</span>
          </a>

          <a className="nav-item">
            <AlertTriangle size={18} />
            Incidents
            <span className="nav-count warning">{incidents.length}</span>
          </a>

          <a className="nav-item">
            <Activity size={18} />
            Health checks
          </a>

          <a className="nav-item">
            <Radio size={18} />
            Simulations
          </a>
        </nav>

        <div className="nav-label tools-label">PREFERENCES</div>

        <nav className="nav-menu">
          <a className="nav-item">
            <Settings size={18} />
            Settings
          </a>

          <a className="nav-item">
            <CircleHelp size={18} />
            Documentation
          </a>
        </nav>

        <div className="sidebar-bottom">
          <div className="plan-card">
            <div className="plan-icon">
              <Zap size={16} />
            </div>

            <strong>Need more visibility?</strong>
            <p>Explore advanced reliability insights.</p>

            <button className="plan-button" type="button">
              Explore features
              <ArrowUpRight size={14} />
            </button>
          </div>

          <div className="user-profile">
            <div className="user-avatar">{initial}</div>

            <div className="user-info">
              <strong>{user.name}</strong>
              <span>{user.email}</span>
            </div>

            <button
              className="logout-button"
              onClick={onLogout}
              type="button"
            >
              Logout
            </button>
          </div>
        </div>
      </aside>

      <main className="main-content">
        <header className="topbar">
          <div className="breadcrumb">
            Workspace <span>/</span> <strong>Overview</strong>
          </div>

          <div className="topbar-actions">
            <div className="demo-indicator">
              <span />
              LIVE DATA
            </div>

            <button
              className="icon-button"
              type="button"
              title="Refresh dashboard"
              onClick={() => setRefreshKey((value) => value + 1)}
            >
              <RefreshCw size={18} />
            </button>

            <button className="icon-button" type="button">
              <Search size={18} />
            </button>

            <button
              className="icon-button notification-button"
              type="button"
            >
              <Bell size={18} />
              <i />
            </button>

            <div className="top-avatar">{initial}</div>
          </div>
        </header>

        <div className="page-content">
          <section className="page-heading">
            <div>
              <div className="eyebrow">RELIABILITY CENTER</div>
              <h1>System overview</h1>
              <p>
                Monitor your services, track incidents, and understand
                system health.
              </p>
            </div>

            <button className="primary-button" type="button">
              <Plus size={17} />
              Add service
            </button>
          </section>

          {error && (
            <div className="welcome-strip">
              <div className="welcome-icon">
                <AlertTriangle size={23} />
              </div>
              <div>
                <strong>Unable to load live dashboard</strong>
                <p>{error}</p>
              </div>
              <button
                className="text-link"
                type="button"
                onClick={() => setRefreshKey((value) => value + 1)}
              >
                Retry
              </button>
            </div>
          )}

          {!error && (
            <section className="welcome-strip">
              <div className="welcome-icon">
                <ShieldCheck size={23} />
              </div>

              <div>
                <strong>Your infrastructure at a glance</strong>
                <p>
                  {loading
                    ? "Retrieving your latest monitoring data..."
                    : `${services.length} service(s) registered. Dashboard metrics are based on recorded health checks.`}
                </p>
              </div>

              <span className="welcome-tag">LIVE</span>
            </section>
          )}

          <section className="metrics-grid">
            <div className="metric-card">
              <div className="metric-top">
                <span>Services monitored</span>
                <div className="metric-icon purple">
                  <Server size={18} />
                </div>
              </div>

              <div className="metric-value">
                {loading ? "—" : formatNumber(metrics?.totalServices)}
              </div>

              <div className="metric-foot">
                <span className="neutral-dot" />
                {formatNumber(metrics?.activeServices)} active services
              </div>
            </div>

            <div className="metric-card">
              <div className="metric-top">
                <span>Operational services</span>
                <div className="metric-icon green">
                  <CheckCircle2 size={18} />
                </div>
              </div>

              <div className="metric-value">
                {loading ? "—" : formatNumber(metrics?.operationalServices)}
              </div>

              <div className="metric-foot positive">
                {metrics && metrics.activeServices > 0
                  ? `${Math.round(
                      (metrics.operationalServices / metrics.activeServices) *
                        100,
                    )}% operational`
                  : "No active services"}
              </div>
            </div>

            <div className="metric-card">
              <div className="metric-top">
                <span>Active incidents</span>
                <div className="metric-icon orange">
                  <AlertTriangle size={18} />
                </div>
              </div>

              <div className="metric-value">
                {loading ? "—" : formatNumber(metrics?.activeIncidents)}
              </div>

              <div className="metric-foot warning-text">
                <span className="warning-dot" />
                {metrics && metrics.activeIncidents > 0
                  ? "Requires attention"
                  : "No active incidents"}
              </div>
            </div>

            <div className="metric-card">
              <div className="metric-top">
                <span>Average response time</span>
                <div className="metric-icon blue">
                  <Gauge size={18} />
                </div>
              </div>

              <div className="metric-value">
                {loading ? "—" : formatNumber(metrics?.averageResponseTime)}
                <span className="metric-sub"> ms</span>
              </div>

              <div className="metric-foot">
                <span className="neutral-dot" />
                Based on the last 24 hours
              </div>
            </div>
          </section>

          <section className="content-grid">
            <div className="panel latency-panel">
              <div className="panel-heading">
                <div>
                  <h2>Response time</h2>
                  <p>Recent health-check response times</p>
                </div>

                <button
                  className="period-select"
                  type="button"
                  onClick={() => setRefreshKey((value) => value + 1)}
                >
                  Last 24 hours
                  <ChevronDown size={14} />
                </button>
              </div>

              <div className="chart-summary">
                <strong>
                  {loading
                    ? "—"
                    : formatNumber(metrics?.averageResponseTime)}
                  <span> ms</span>
                </strong>

                <span className="chart-caption">
                  Average response time across monitored services
                </span>
              </div>

              <div className="chart">
                <div className="chart-y-labels">
                  <span>1,000 ms</span>
                  <span>750 ms</span>
                  <span>500 ms</span>
                  <span>250 ms</span>
                  <span>0 ms</span>
                </div>

                <div className="chart-area">
                  <div className="chart-gridlines">
                    <i />
                    <i />
                    <i />
                    <i />
                    <i />
                  </div>

                  <div className="chart-bars">
                    {chartBars.map((height, index) => (
                      <div
                        key={chartChecks[index].id}
                        className="chart-bar"
                        style={{ height: `${height}%` }}
                        title={`${chartChecks[index].response_time_ms ?? "—"} ms`}
                      />
                    ))}
                  </div>

                  {!loading && chartBars.length === 0 && (
                    <div className="chart-empty">
                      No response-time history available yet.
                    </div>
                  )}
                </div>
              </div>

              <div className="chart-x-labels">
                <span>Earlier</span>
                <span>Recent</span>
                <span>Latest checks</span>
              </div>
            </div>

            <div className="panel incident-panel">
              <div className="panel-heading">
                <div>
                  <h2>Active incidents</h2>
                  <p>Issues that need your attention</p>
                </div>

                <button className="text-link" type="button">
                  View all
                  <ArrowUpRight size={14} />
                </button>
              </div>

              <div className="incident-list">
                {incidents.map((incident) => {
                  const color =
                    incident.status === "RECOVERING" ? "blue" : "yellow";

                  return (
                    <div className="incident-item" key={incident.id}>
                      <div className={`incident-symbol ${color}`}>
                        <AlertTriangle size={17} />
                      </div>

                      <div className="incident-details">
                        <strong>{incident.title}</strong>
                        <span>{incident.service_name}</span>

                        <small>
                          <Clock3 size={12} />
                          {formatTime(incident.started_at)}
                        </small>
                      </div>

                      <span className={`incident-status ${color}`}>
                        {incident.status}
                      </span>
                    </div>
                  );
                })}

                {!loading && incidents.length === 0 && (
                  <div className="chart-empty">
                    No active incidents. Your services are looking good.
                  </div>
                )}
              </div>

              <div className="incident-footer">
                <span className="warning-dot" />
                {incidents.length} incidents currently active
              </div>
            </div>
          </section>

          <section className="panel services-panel">
            <div className="panel-heading">
              <div>
                <h2>Monitored services</h2>
                <p>
                  Current health and performance of your endpoints
                </p>
              </div>

              <button
                className="text-link"
                type="button"
                onClick={() => setRefreshKey((value) => value + 1)}
              >
                Refresh
                <RefreshCw size={14} />
              </button>
            </div>

            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>SERVICE</th>
                    <th>STATUS</th>
                    <th>UPTIME</th>
                    <th>RESPONSE TIME</th>
                    <th>LAST CHECK</th>
                  </tr>
                </thead>

                <tbody>
                  {services.map((service) => {
                    const color = getStatusColor(service.status);

                    return (
                      <tr key={service.id}>
                        <td>
                          <div className="service-name">
                            <div className="service-symbol">
                              <Command size={16} />
                            </div>

                            <div>
                              <strong>{service.name}</strong>
                              <span>{service.url}</span>
                            </div>
                          </div>
                        </td>

                        <td>
                          <span className={`service-status ${color}`}>
                            <i />
                            {getStatusLabel(service.status)}
                          </span>
                        </td>

                        <td className="table-number">
                          {formatUptime(service.uptime_percentage)}
                        </td>

                        <td className="table-number">
                          {service.latest_response_time_ms === null
                            ? "—"
                            : `${formatNumber(
                                service.latest_response_time_ms,
                              )} ms`}
                        </td>

                        <td className="last-check">
                          {formatTime(service.last_checked_at)}
                        </td>
                      </tr>
                    );
                  })}

                  {!loading && services.length === 0 && (
                    <tr>
                      <td colSpan={5}>
                        <div className="chart-empty">
                          No services registered yet.
                        </div>
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            <div className="table-footer">
              <span>
                Showing {services.length} of {services.length} services
              </span>
              <span>
                {loading ? "Loading..." : "Live database data"}
                <Activity size={13} />
              </span>
            </div>
          </section>

          <footer className="footer">
            <span>© 2026 Veylix. Built for reliability.</span>

            <span>
              <span className="live-dot" />
              {loading
                ? "Loading system status"
                : allOperational
                  ? "All monitored services operational"
                  : "Check service status"}
              <span className="footer-divider">·</span>
              <span>System status</span>
            </span>
          </footer>
        </div>
      </main>
    </div>
  );
}

export default function App() {
  const [user, setUser] = useState<AuthUser | null>(() => {
    const token = localStorage.getItem("veylix_token");
    const savedUser = localStorage.getItem("veylix_user");

    if (!token || !savedUser) {
      return null;
    }

    try {
      return JSON.parse(savedUser) as AuthUser;
    } catch {
      localStorage.removeItem("veylix_user");
      localStorage.removeItem("veylix_token");
      return null;
    }
  });

  function handleAuthenticated(authenticatedUser: AuthUser) {
    localStorage.setItem(
      "veylix_user",
      JSON.stringify(authenticatedUser),
    );

    setUser(authenticatedUser);
  }

  function handleLogout() {
    localStorage.removeItem("veylix_token");
    localStorage.removeItem("veylix_user");
    setUser(null);
  }

  if (!user) {
    return <AuthPage onAuthenticated={handleAuthenticated} />;
  }

  return <Dashboard user={user} onLogout={handleLogout} />;
}
