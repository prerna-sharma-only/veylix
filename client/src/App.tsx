import { useCallback, useEffect, useMemo, useState } from "react";
import type { FormEvent, ReactNode } from "react";

import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  ChevronDown,
  CircleHelp,
  Clock3,
  Command,
  Gauge,
  LayoutDashboard,
  LogOut,
  Plus,
  Radio,
  RefreshCw,
  Search,
  Server,
  Settings,
  ShieldCheck,
  Sparkles,
  Wifi,
  X,
  Zap,
} from "lucide-react";

import AuthPage from "./components/AuthPage";
import { apiRequest } from "./lib/api";
import "./App.css";
import "./analytics.css";
import "./responsive-fixes.css";
import { createVeylixSocket } from "./lib/socket";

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

interface SimulationRun {
  id?: string;
  service_id?: string;
  service_name?: string;
  scenario_type?: string;
  scenarioType?: string;
  status?: string;
  result?: unknown;
  created_at?: string;
  completed_at?: string;
  [key: string]: unknown;
}

type View = "overview" | "services" | "incidents" | "checks" | "simulations" | "settings" | "docs";

const emptyMetrics: DashboardMetrics = {
  totalServices: 0,
  activeServices: 0,
  operationalServices: 0,
  activeIncidents: 0,
  averageUptime: null,
  averageResponseTime: null,
};

const emptyServices: MonitoredService[] = [];

function formatNumber(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(Number(value))) return "—";
  return Math.round(Number(value)).toLocaleString();
}

function formatUptime(value: number | string | null | undefined): string {
  if (value == null || !Number.isFinite(Number(value))) return "—";
  return `${Number(value).toFixed(2)}%`;
}

function timeAgo(value: string | null | undefined): string {
  if (!value) return "No checks yet";
  const time = new Date(value).getTime();
  if (!Number.isFinite(time)) return "Unknown";
  const seconds = Math.max(0, Math.floor((Date.now() - time) / 1000));
  if (seconds < 60) return "Just now";
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)}h ago`;
  return new Date(value).toLocaleDateString();
}

function dateTime(value: string | null | undefined): string {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date.toLocaleString() : "—";
}

function statusLabel(status?: string | null): string {
  switch ((status ?? "").toUpperCase()) {
    case "UP": return "Operational";
    case "DOWN": return "Down";
    case "DEGRADED": return "Degraded";
    case "PAUSED": return "Paused";
    case "OPEN": return "Open";
    case "RECOVERING": return "Recovering";
    case "RESOLVED": return "Resolved";
    case "COMPLETED": return "Completed";
    case "FAILED": return "Failed";
    case "RUNNING": return "Running";
    default: return "Awaiting data";
  }
}

function statusClass(status?: string | null): string {
  switch ((status ?? "").toUpperCase()) {
    case "UP":
    case "RESOLVED":
    case "COMPLETED":
      return "green";

    case "DOWN":
    case "OPEN":
    case "FAILED":
      return "red";

    case "DEGRADED":
      return "yellow";

    case "RECOVERING":
    case "RUNNING":
      return "blue";

    case "PAUSED":
    default:
      return "muted";
  }
}

function responseData<T>(result: unknown): T {
  if (result && typeof result === "object" && "data" in result) {
    return (result as { data: T }).data;
  }
  return result as T;
}

function Dashboard({ user, onLogout }: { user: AuthUser; onLogout: () => void }) {
  const [view, setView] = useState<View>("overview");
  const [dashboard, setDashboard] = useState<DashboardData | null>(null);
  const [simulations, setSimulations] = useState<SimulationRun[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [modalOpen, setModalOpen] = useState(false);
  const [editingService, setEditingService] = useState<MonitoredService | null>(null);
  const [busy, setBusy] = useState(false);
  const [serviceName, setServiceName] = useState("");
  const [serviceUrl, setServiceUrl] = useState("");
  const [intervalSeconds, setIntervalSeconds] = useState("60");
  const [simulationService, setSimulationService] = useState("");
  const [scenario, setScenario] = useState("HTTP_500");
  const [search, setSearch] = useState("");
  const [refreshKey, setRefreshKey] = useState(0);
  const [socketConnected, setSocketConnected] = useState(false);

  const initial = user.name.trim().charAt(0).toUpperCase() || "V";
  const metrics = dashboard?.metrics ?? emptyMetrics;
  const services = dashboard?.services ?? emptyServices;
  const incidents = dashboard?.incidents ?? [];
  const checks = dashboard?.recentChecks ?? [];



  const loadDashboard = useCallback(async () => {
    const result = await apiRequest<{ success: boolean; data: DashboardData }>("/services/dashboard");
    if (!result?.data) throw new Error("The dashboard returned an invalid response.");
    setDashboard(result.data);
  }, []);

  const loadSimulations = useCallback(async () => {
    const result = await apiRequest<unknown>("/simulations");
    const data = responseData<SimulationRun[]>(result);
    setSimulations(Array.isArray(data) ? data : []);
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      setError("");
      try {
        await loadDashboard();
        if (!cancelled && view === "simulations") await loadSimulations();
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : "Unable to load dashboard.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => { cancelled = true; };
  }, [loadDashboard, loadSimulations, refreshKey, view]);

  // Keep one authenticated Socket.IO connection for this signed-in dashboard.
  // REST remains the source of truth; socket events simply trigger a fresh read.
  useEffect(() => {
    const token = localStorage.getItem("veylix_token");
    if (!token) return;

    const socket = createVeylixSocket(token);

    const handleConnect = () => {
      setSocketConnected(true);
      // Resync after the initial connection and every successful reconnection.
      setRefreshKey((key) => key + 1);
    };

    const handleDisconnect = () => {
      setSocketConnected(false);
    };

    const handleConnectError = (socketError: Error) => {
      setSocketConnected(false);
      // Invalid/expired JWTs are permanent failures; do not keep retrying them.
      if (socketError.message.toLowerCase().includes("unauthorized")) {
        socket.disconnect();
        setError("The real-time connection was rejected. Please sign out and sign in again.");
      }
    };

    const handleServerUpdate = () => {
      setRefreshKey((key) => key + 1);
    };

    socket.on("connect", handleConnect);
    socket.on("disconnect", handleDisconnect);
    socket.on("connect_error", handleConnectError);
    socket.on("health_check:created", handleServerUpdate);
    socket.on("incident:updated", handleServerUpdate);
    socket.on("simulation:completed", handleServerUpdate);

    socket.connect();

    return () => {
      socket.removeAllListeners();
      socket.disconnect();
    };
  }, []);

  const refresh = () => {
    setRefreshing(true);
    setRefreshKey((key) => key + 1);
    window.setTimeout(() => setRefreshing(false), 700);
  };

  const notify = (message: string) => {
    setNotice(message);
    window.setTimeout(() => setNotice(""), 3500);
  };

  function openAddServiceModal() {
    setEditingService(null);
    setServiceName("");
    setServiceUrl("");
    setIntervalSeconds("60");
    setError("");
    setModalOpen(true);
  }

  function openEditServiceModal(service: MonitoredService) {
    setEditingService(service);
    setServiceName(service.name);
    setServiceUrl(service.url);
    setIntervalSeconds(String(service.interval_seconds));
    setError("");
    setModalOpen(true);
  }

  function closeServiceModal() {
    if (busy) return;
    setModalOpen(false);
    setEditingService(null);
    setServiceName("");
    setServiceUrl("");
    setIntervalSeconds("60");
  }

  async function addService(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await apiRequest("/services", {
        method: "POST",
        body: JSON.stringify({
          name: serviceName.trim(),
          url: serviceUrl.trim(),
          intervalSeconds: Number(intervalSeconds),
        }),
      });
      setModalOpen(false);
      setServiceName("");
      setServiceUrl("");
      setIntervalSeconds("60");
      refresh();
      notify("Service added. Monitoring has been scheduled.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not add service.");
    } finally {
      setBusy(false);
    }
  }

  async function updateService(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editingService) return;

    setBusy(true);
    setError("");

    try {
      await apiRequest(`/services/${editingService.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          name: serviceName.trim(),
          url: serviceUrl.trim(),
          intervalSeconds: Number(intervalSeconds),
        }),
      });

      setModalOpen(false);
      setEditingService(null);
      setServiceName("");
      setServiceUrl("");
      setIntervalSeconds("60");
      refresh();
      notify("Service updated successfully. Monitoring settings have been synchronized.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update service.");
    } finally {
      setBusy(false);
    }
  }

  async function toggleService(service: MonitoredService) {
    setBusy(true);
    try {
      await apiRequest(`/services/${service.id}/status`, {
        method: "PATCH",
        body: JSON.stringify({ isActive: !service.is_active }),
      });
      await loadDashboard();
      notify(service.is_active ? "Monitoring paused." : "Monitoring resumed.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update service.");
    } finally {
      setBusy(false);
    }
  }

  async function changeInterval(serviceId: string, value: string) {
    setBusy(true);
    try {
      await apiRequest(`/services/${serviceId}/interval`, {
        method: "PATCH",
        body: JSON.stringify({ intervalSeconds: Number(value) }),
      });
      await loadDashboard();
      notify("Monitoring interval updated.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update interval.");
    } finally {
      setBusy(false);
    }
  }

  async function runSimulation(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!simulationService) return;
    setBusy(true);
    setError("");
    try {
      await apiRequest("/simulations", {
        method: "POST",
        body: JSON.stringify({ serviceId: simulationService, scenarioType: scenario }),
      });
      await loadSimulations();
      notify("Simulation completed. View its result in run history.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Simulation could not run.");
    } finally {
      setBusy(false);
    }
  }

  const filteredServices = useMemo(
    () => services.filter((service) =>
      `${service.name} ${service.url}`.toLowerCase().includes(search.toLowerCase()),
    ),
    [services, search],
  );

  const chartChecks = checks.slice(0, 32).reverse();
  const maxLatency = Math.max(1000, ...chartChecks.map((check) => check.response_time_ms ?? 0));
  const activeServices = services.filter((service) => service.is_active);

const hasActiveIncidents =
  metrics.activeIncidents > 0 || incidents.length > 0;

const hasDownServices = activeServices.some(
  (service) => service.status === "DOWN",
);

const hasDegradedServices = activeServices.some(
  (service) => service.status === "DEGRADED",
);

const allOperational =
  activeServices.length > 0 &&
  activeServices.every((service) => service.status === "UP") &&
  !hasActiveIncidents;

const systemHealth = loading
  ? {
      title: "Checking system health…",
      message: "Fetching the latest monitoring information.",
      footer: "Syncing workspace",
      tone: "loading",
    }
  : hasActiveIncidents
    ? {
        title: "Attention required.",
        message: `${Math.max(metrics.activeIncidents, incidents.length)} active incident(s) need investigation.`,
        footer: "Active incidents require attention",
        tone: "danger",
      }
    : hasDownServices
      ? {
          title: "Service disruption detected.",
          message: "One or more active services are currently down.",
          footer: "Service disruption detected",
          tone: "danger",
        }
      : hasDegradedServices
        ? {
            title: "Performance needs attention.",
            message: "One or more active services are reporting degraded performance.",
            footer: "Degraded service performance",
            tone: "warning",
          }
        : activeServices.length === 0
          ? {
              title: "No active monitoring.",
              message: "Activate a monitored service to start tracking reliability.",
              footer: "No active monitors",
              tone: "muted",
            }
          : allOperational
            ? {
                title: "Everything looks healthy.",
                message: "All active services are operational. No unresolved incidents.",
                footer: "All active services operational",
                tone: "healthy",
              }
            : {
                title: "Monitoring in progress.",
                message: "Waiting for sufficient health-check data to determine service status.",
                footer: "Monitoring status pending",
                tone: "loading",
              };

  const navGroups = [
    {
      label: "MONITOR",
      items: [
        { id: "overview" as View, label: "Overview", icon: LayoutDashboard },
        { id: "services" as View, label: "Services", icon: Server, count: services.length },
        { id: "incidents" as View, label: "Incidents", icon: AlertTriangle, count: incidents.length },
        { id: "checks" as View, label: "Health checks", icon: Activity },
        { id: "simulations" as View, label: "Simulations", icon: Radio },
      ],
    },
    {
      label: "WORKSPACE",
      items: [
        { id: "settings" as View, label: "Settings", icon: Settings },
        { id: "docs" as View, label: "Documentation", icon: CircleHelp },
      ],
    },
  ];

  const pageTitles: Record<View, { title: string; subtitle: string }> = {
    overview: { title: "System overview", subtitle: "A real-time view of your application reliability." },
    services: { title: "Your services", subtitle: "Manage monitored endpoints and their check schedules." },
    incidents: { title: "Incident center", subtitle: "Track service disruptions and recovery progress." },
    checks: { title: "Health check history", subtitle: "Inspect recent endpoint checks and response details." },
    simulations: { title: "Simulation lab", subtitle: "Safely explore failure scenarios against your monitored services." },
    settings: { title: "Workspace settings", subtitle: "Your Veylix account and monitoring workspace." },
    docs: { title: "Documentation", subtitle: "Understand how Veylix monitors service reliability." },
  };

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-mark"><Activity size={20} /></div>
          <span>veylix<span className="brand-dot">.</span></span>
          <span className="brand-edition">BETA</span>
        </div>

        <button className="workspace workspace-button" type="button" onClick={() => setView("overview")}>
          <div className="workspace-avatar">{initial}</div>
          <div className="workspace-info"><strong>Personal workspace</strong><span>Free plan</span></div>
          <ChevronDown size={15} />
        </button>

        {navGroups.map((group) => (
          <div className="nav-group" key={group.label}>
            <div className="nav-label">{group.label}</div>
            <nav className="nav-menu">
              {group.items.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    className={`nav-item ${view === item.id ? "active" : ""}`}
                    type="button"
                    onClick={() => { setView(item.id); setError(""); }}
                  >
                    <Icon size={17} />
                    <span>{item.label}</span>
                    {"count" in item && <span className="nav-count">{item.count}</span>}
                  </button>
                );
              })}
            </nav>
          </div>
        ))}

        <div className="sidebar-bottom">
          <div className="plan-card">
            <div className="plan-card-top"><Sparkles size={15} /><span>RELIABILITY INSIGHTS</span></div>
            <strong>Know before users do.</strong>
            <p>Keep an eye on uptime, latency, and service health in one place.</p>
            <button type="button" className="plan-button" onClick={() => setView("docs")}>Explore Veylix <ArrowUpRight size={13} /></button>
          </div>
          <div className="user-profile">
            <div className="user-avatar">{initial}</div>
            <div className="user-info"><strong title={user.name}>{user.name}</strong><span title={user.email}>{user.email}</span></div>
            <button className="logout-button" type="button" title="Sign out" aria-label="Sign out" onClick={onLogout}><LogOut size={15} /></button>
          </div>
        </div>
      </aside>

      <main className="main-content">
        <header className="topbar">
          <div className="breadcrumb"><span>Workspace</span><span className="crumb-slash">/</span><strong>{pageTitles[view].title}</strong></div>
          <div className="topbar-actions">
            <div className="demo-indicator" title="Authenticated Socket.IO connection status">
              <span /> {socketConnected ? "LIVE CONNECTION" : "SOCKET OFFLINE"}
            </div>
            <button className={`icon-button ${refreshing ? "is-spinning" : ""}`} type="button" title="Refresh data" onClick={refresh}><RefreshCw size={17} /></button>
            <div className="topbar-divider" />
            <div className="top-avatar">{initial}</div>
          </div>
        </header>

        <div className="page-content">
          <section className="page-heading">
            <div>
              <div className="eyebrow">VEYLIX / RELIABILITY CENTER</div>
              <h1>{pageTitles[view].title}</h1>
              <p>{pageTitles[view].subtitle}</p>
            </div>
            {view !== "settings" && view !== "docs" && (
              <button
                className="primary-button"
                type="button"
                onClick={openAddServiceModal}
                aria-label="Add a monitored service"
                title="Add a monitored service"
              >
                <Plus size={16} /> Add service
              </button>
            )}
          </section>

          {error && (
            <div className="alert-banner">
              <AlertTriangle size={18} />
              <div><strong>Something needs attention</strong><span>{error}</span></div>
              <button type="button" onClick={() => setError("")} aria-label="Dismiss"><X size={16} /></button>
            </div>
          )}
          {notice && <div className="notice-banner"><CheckCircle2 size={17} />{notice}</div>}

          {view === "overview" && (
            <>
              <section className={`welcome-strip health-${systemHealth.tone}`}>
  <div className="welcome-icon">
    {systemHealth.tone === "danger" ? (
      <AlertTriangle size={22} />
    ) : (
      <ShieldCheck size={22} />
    )}
  </div>

  <div>
    <strong>{systemHealth.title}</strong>
    <p>
      {systemHealth.message}
      {!loading &&
        ` · ${metrics.activeServices} active monitors · ${metrics.activeIncidents} active incidents.`}
    </p>
  </div>

  <span className="welcome-tag">
    <span className="pulse-dot" />
    {loading ? "SYNCING" : "LIVE"}
  </span>
</section>

              <section className="metrics-grid">
                <MetricCard label="Services monitored" value={loading ? "—" : formatNumber(metrics.totalServices)} foot={`${formatNumber(metrics.activeServices)} active monitors`} icon={<Server size={18} />} tone="purple" />
                <MetricCard label="Operational services" value={loading ? "—" : formatNumber(metrics.operationalServices)} foot={metrics.activeServices ? `${Math.round(metrics.operationalServices / metrics.activeServices * 100)}% of active services` : "No active services"} icon={<CheckCircle2 size={18} />} tone="green" />
                <MetricCard label="Active incidents" value={loading ? "—" : formatNumber(metrics.activeIncidents)} foot={metrics.activeIncidents ? "Requires investigation" : "No unresolved incidents"} icon={<AlertTriangle size={18} />} tone="orange" />
                <MetricCard label="Average response" value={loading ? "—" : formatNumber(metrics.averageResponseTime)} suffix="ms" foot="Across recorded health checks" icon={<Gauge size={18} />} tone="blue" />
              </section>

              <section className="content-grid">
                <div className="panel latency-panel">
                  <div className="panel-heading"><div><h2>Response time</h2><p>Recent endpoint performance</p></div><span className="subtle-pill">RECENT CHECKS</span></div>
                  <div className="chart-summary"><strong>{loading ? "—" : formatNumber(metrics.averageResponseTime)}<span> ms</span></strong><span className="chart-caption">Average response time</span></div>
                  <div className="chart">
                    <div className="chart-y-labels"><span>1,000 ms</span><span>750 ms</span><span>500 ms</span><span>250 ms</span><span>0 ms</span></div>
                    <div className="chart-area">
                      <div className="chart-gridlines"><i /><i /><i /><i /><i /></div>
                      <div className="chart-bars">
                        {chartChecks.map((check) => {
                          const value = check.response_time_ms ?? 0;
                          return <div key={check.id} className={`chart-bar ${check.status === "DOWN" ? "bar-down" : ""}`} style={{ height: `${Math.max(4, value / maxLatency * 100)}%` }} title={`${value} ms · ${check.service_name}`} />;
                        })}
                      </div>
                      {!loading && chartChecks.length === 0 && <div className="chart-empty">Your response-time history will appear here.</div>}
                    </div>
                  </div>
                  <div className="chart-x-labels"><span>Earlier</span><span>Recent</span><span>Latest checks</span></div>
                </div>

                <div className="panel incident-panel">
                  <div className="panel-heading"><div><h2>Active incidents</h2><p>Issues that need attention</p></div><button className="text-link" type="button" onClick={() => setView("incidents")}>View all <ArrowUpRight size={14} /></button></div>
                  <div className="incident-list">
                    {incidents.slice(0, 4).map((incident) => (
                      <IncidentRow key={incident.id} incident={incident} />
                    ))}
                    {!loading && incidents.length === 0 && <EmptyState icon={<ShieldCheck size={20} />} title="All clear" text="No active incidents right now." />}
                  </div>
                  <div className="incident-footer"><span className="warning-dot" />{incidents.length} unresolved incident{incidents.length === 1 ? "" : "s"}</div>
                </div>
              </section>

              <ServiceHealthAnalytics services={services} loading={loading} />

              <ServicesPanel services={services.slice(0, 5)} loading={loading} onViewAll={() => setView("services")} />
            </>
          )}

          {view === "services" && (
            <section className="panel full-panel">
              <div className="panel-heading panel-heading-spaced"><div><h2>Monitored endpoints</h2><p>Manage your service checks and monitoring schedules.</p></div><div className="search-box"><Search size={15} /><input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search services…" /></div></div>
              <div
                className="table-wrap services-table-wrap"
                role="region"
                aria-label="Monitored services table"
                tabIndex={0}
              >
                <table>
                  <thead>
                    <tr>
                      <th>SERVICE</th>
                      <th>STATUS</th>
                      <th>UPTIME</th>
                      <th>RESPONSE</th>
                      <th>CHECK INTERVAL</th>
                      <th>LAST CHECK</th>
                      <th>ACTION</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredServices.map((service) => (
                      <tr key={service.id}>
                        <td><ServiceName service={service} /></td>
                        <td><StatusBadge status={service.is_active ? service.status : "PAUSED"} /></td>
                        <td className="table-number">{formatUptime(service.uptime_percentage)}</td>
                        <td className="table-number">
                          {service.latest_response_time_ms == null
                            ? "—"
                            : `${formatNumber(service.latest_response_time_ms)} ms`}
                        </td>
                        <td>
                          <select
                            className="inline-select"
                            value={String(service.interval_seconds)}
                            disabled={busy}
                            onChange={(e) => void changeInterval(service.id, e.target.value)}
                          >
                            <option value="30">30 seconds</option>
                            <option value="60">1 minute</option>
                            <option value="120">2 minutes</option>
                            <option value="300">5 minutes</option>
                            <option value="600">10 minutes</option>
                            <option value="3600">1 hour</option>
                          </select>
                        </td>
                        <td className="last-check">{timeAgo(service.last_checked_at)}</td>
                        <td>
                          <div className="service-actions">
                            <button
                              className="small-action small-action-edit"
                              type="button"
                              disabled={busy}
                              onClick={() => openEditServiceModal(service)}
                            >
                              Edit
                            </button>
                            <button
                              className="small-action"
                              type="button"
                              disabled={busy}
                              onClick={() => void toggleService(service)}
                            >
                              {service.is_active ? "Pause" : "Resume"}
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                    {!loading && filteredServices.length === 0 && (
                      <tr>
                        <td colSpan={7}>
                          <EmptyState
                            icon={<Server size={20} />}
                            title="No services found"
                            text={search ? "Try another search term." : "Add your first endpoint to start monitoring."}
                          />
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
              <p className="table-scroll-hint">
                Swipe horizontally to view all service details.
              </p>
              <div className="table-footer"><span>{filteredServices.length} service{filteredServices.length === 1 ? "" : "s"}</span><span>Changes are saved to your workspace</span></div>
            </section>
          )}

          {view === "incidents" && (
            <section className="panel full-panel">
              <div className="panel-heading"><div><h2>Incident timeline</h2><p>Open and recovering incidents for your services.</p></div><span className="subtle-pill">{incidents.length} ACTIVE</span></div>
              {incidents.length ? <div className="large-list">{incidents.map((incident) => <IncidentRow key={incident.id} incident={incident} expanded />)}</div> : <EmptyState icon={<ShieldCheck size={22} />} title="No active incidents" text="When a monitored service has a sustained failure, it will appear here." />}
            </section>
          )}

          {view === "checks" && (
            <section className="panel full-panel">
              <div className="panel-heading"><div><h2>Recent health checks</h2><p>Latest results recorded by the monitoring workers.</p></div><span className="subtle-pill">{checks.length} RECORDS</span></div>
              <div className="table-wrap"><table><thead><tr><th>SERVICE</th><th>RESULT</th><th>HTTP STATUS</th><th>RESPONSE TIME</th><th>CHECKED AT</th></tr></thead><tbody>
                {checks.map((check) => <tr key={check.id}><td><div className="compact-service"><span className="compact-service-icon"><Activity size={14} /></span><strong>{check.service_name}</strong></div></td><td><StatusBadge status={check.status} /></td><td className="table-number">{check.http_status_code ?? "—"}</td><td className="table-number">{check.response_time_ms == null ? "—" : `${formatNumber(check.response_time_ms)} ms`}</td><td className="last-check">{dateTime(check.checked_at)}</td></tr>)}
                {!loading && checks.length === 0 && <tr><td colSpan={5}><EmptyState icon={<Activity size={20} />} title="No health checks yet" text="Checks will appear after your first scheduled monitoring run." /></td></tr>}
              </tbody></table></div>
            </section>
          )}

          {view === "simulations" && (
            <>
              <section className="simulation-intro">
                <div className="simulation-icon"><Radio size={23} /></div>
                <div><span className="eyebrow">CONTROLLED TEST ENVIRONMENT</span><h2>Test how your system responds.</h2><p>Run a scenario against a monitored service and inspect the recorded simulation result.</p></div>
              </section>
              <section className="panel simulation-panel">
                <div className="panel-heading"><div><h2>Configure simulation</h2><p>Choose a service and a scenario to run.</p></div><span className="subtle-pill">SAFE LAB</span></div>
                <form className="simulation-form" onSubmit={runSimulation}>
                  <label className="form-field"><span>Target service</span><select className="form-input" value={simulationService} onChange={(e) => setSimulationService(e.target.value)} required><option value="">Select a monitored service</option>{services.map((service) => <option key={service.id} value={service.id}>{service.name}</option>)}</select></label>
                  <label className="form-field"><span>Scenario</span><select className="form-input" value={scenario} onChange={(e) => setScenario(e.target.value)}><option value="HTTP_500">HTTP 500 · Server error</option><option value="HTTP_200">HTTP 200 · Healthy response</option><option value="SLOW_RESPONSE">Slow response · High latency</option><option value="UNAVAILABLE">Unavailable · Service outage</option><option value="INTERMITTENT">Intermittent · Unstable response</option></select></label>
                  <button className="primary-button" type="submit" disabled={busy || !simulationService}><Zap size={15} />{busy ? "Running…" : "Run simulation"}</button>
                </form>
                <div className="simulation-note"><ShieldCheck size={16} /><span>Simulation results are isolated from production health-check history and incident records. Use this lab to explore scenarios safely.</span></div>
              </section>
              <section className="panel full-panel">
                <div className="panel-heading"><div><h2>Simulation history</h2><p>Previously executed test scenarios.</p></div><button className="text-link" type="button" onClick={() => void loadSimulations()}>Refresh history <RefreshCw size={13} /></button></div>
                <div className="table-wrap"><table><thead><tr><th>SCENARIO</th><th>SERVICE</th><th>STATUS</th><th>CREATED</th></tr></thead><tbody>
                  {simulations.map((run, index) => <tr key={run.id ?? `${run.created_at ?? "run"}-${index}`}><td><strong>{String(run.scenario_type ?? run.scenarioType ?? "Simulation").replaceAll("_", " ")}</strong></td><td>{String(run.service_name ?? services.find((s) => s.id === run.service_id)?.name ?? "—")}</td><td><StatusBadge status={String(run.status ?? "UNKNOWN").toUpperCase()} /></td><td className="last-check">{dateTime(run.created_at)}</td></tr>)}
                  {!simulations.length && <tr><td colSpan={4}><EmptyState icon={<Radio size={20} />} title="No simulations yet" text="Run your first scenario to see its history here." /></td></tr>}
                </tbody></table></div>
              </section>
            </>
          )}

          {view === "settings" && (
            <section className="panel info-panel"><div className="info-panel-icon"><Settings size={22} /></div><h2>Workspace settings</h2><p>You're signed in to your personal Veylix workspace.</p><div className="settings-row"><span>Account name</span><strong>{user.name}</strong></div><div className="settings-row"><span>Email address</span><strong>{user.email}</strong></div><div className="settings-row"><span>Monitoring services</span><strong>{services.length}</strong></div><button className="secondary-button" type="button" onClick={onLogout}><LogOut size={15} /> Sign out</button></section>
          )}

          {view === "docs" && (
            <div className="documentation">
              <section className="docs-intro">
                <span className="eyebrow">PRODUCT GUIDE</span>
                <h2>Understanding Veylix</h2>
                <p>
                  Veylix is an application reliability and incident intelligence platform
                  designed to monitor service availability, identify disruptions, track
                  recovery, and help developers understand application health from one workspace.
                </p>
                <div className="docs-intro-meta">
                  <span>Application Reliability Platform</span>
                  <span>Developer-focused monitoring</span>
                  <span>Version 1.0 · Beta</span>
                </div>
              </section>

              <section className="docs-section">
                <div className="docs-section-heading">
                  <span className="eyebrow">CORE CAPABILITIES</span>
                  <h2>What Veylix provides</h2>
                  <p>A centralized workspace for monitoring, investigating, and understanding service reliability.</p>
                </div>
                <div className="docs-grid">
                  <DocCard icon={<Activity size={19} />} title="Service monitoring" text="Register HTTP and HTTPS endpoints and configure monitoring intervals. Background workers execute scheduled checks and record service availability, HTTP status, and response time." />
                  <DocCard icon={<Gauge size={19} />} title="Performance insights" text="Review recent response-time measurements, uptime percentages, operational service counts, and average response times to understand endpoint performance." />
                  <DocCard icon={<AlertTriangle size={19} />} title="Incident management" text="Detect sustained service failures and create incidents. Track OPEN, RECOVERING, and RESOLVED states through a controlled incident lifecycle." />
                  <DocCard icon={<Radio size={19} />} title="Simulation environment" text="Run controlled HTTP 500, HTTP 200, slow-response, unavailable, and intermittent scenarios. Simulation records remain isolated from real health checks and incidents." />
                  <DocCard icon={<Wifi size={19} />} title="Real-time updates" text="Authenticated Socket.IO connections deliver health-check, incident, and simulation events. The dashboard refreshes its data after receiving relevant events." />
                  <DocCard icon={<ShieldCheck size={19} />} title="Endpoint security" text="Validate endpoint URLs, restrict local and private network destinations, resolve DNS safely, and apply request limits to reduce server-side request forgery risks." />
                </div>
              </section>

              <section className="docs-section">
                <div className="docs-section-heading">
                  <span className="eyebrow">HOW IT WORKS</span>
                  <h2>Monitoring workflow</h2>
                  <p>Background processing separates scheduled monitoring work from normal API requests.</p>
                </div>
                <div className="docs-workflow">
                  <article><span>01</span><div><h3>Register an endpoint</h3><p>Add a service name, HTTP or HTTPS endpoint, and preferred monitoring interval.</p></div></article>
                  <article><span>02</span><div><h3>Schedule health checks</h3><p>The scheduler manages recurring jobs and places monitoring tasks into the background queue.</p></div></article>
                  <article><span>03</span><div><h3>Record monitoring results</h3><p>Workers execute checks and persist status, response time, and timestamps in PostgreSQL.</p></div></article>
                  <article><span>04</span><div><h3>Evaluate service reliability</h3><p>The incident processor evaluates consecutive results and updates incident lifecycle states.</p></div></article>
                  <article><span>05</span><div><h3>Update the dashboard</h3><p>Socket.IO events notify connected clients, while REST APIs provide the latest persisted data.</p></div></article>
                </div>
              </section>

              <section className="docs-section">
                <div className="docs-section-heading">
                  <span className="eyebrow">ENGINEERING</span>
                  <h2>Technology and architecture</h2>
                  <p>Veylix uses a modular backend architecture and a separate React-based dashboard.</p>
                </div>
                <div className="docs-tech-grid">
                  <article><strong>Frontend</strong><p>React, TypeScript, Vite, CSS, and Lucide Icons</p></article>
                  <article><strong>Backend</strong><p>Node.js, Express.js, TypeScript, and REST APIs</p></article>
                  <article><strong>Database</strong><p>PostgreSQL for persistent relational data</p></article>
                  <article><strong>Background processing</strong><p>Redis and BullMQ for queues and scheduled jobs</p></article>
                  <article><strong>Real-time communication</strong><p>Socket.IO with Redis adapter support</p></article>
                  <article><strong>Security and validation</strong><p>JWT authentication, bcrypt, Zod, rate limiting, and endpoint validation</p></article>
                </div>
              </section>

              <section className="docs-section docs-safety">
                <div className="docs-section-heading">
                  <span className="eyebrow">RELIABILITY AND SAFETY</span>
                  <h2>Built with operational safeguards</h2>
                </div>
                <ul>
                  <li>Authenticated API access for user-specific monitoring data.</li>
                  <li>Input validation and consistent API error handling.</li>
                  <li>Rate limiting with differentiated API and authentication policies.</li>
                  <li>Database transactions and idempotent health-check processing.</li>
                  <li>Graceful handling of duplicate and stale background jobs.</li>
                  <li>Health, liveness, and readiness endpoints for service checks.</li>
                  <li>Structured request logging and request ID tracking.</li>
                  <li>Integration, security, concurrency, scheduler, and resilience tests.</li>
                </ul>
              </section>

              <section className="docs-about">
                <div>
                  <span className="eyebrow">PROJECT INFORMATION</span>
                  <h2>About this project</h2>
                  <p>
                    Veylix is an independently developed software engineering project
                    focused on application reliability, backend engineering, monitoring
                    workflows, and incident intelligence.
                  </p>
                </div>
                <div className="docs-author">
                  <span>Designed and developed by</span>
                  <strong>Prerna Sharma</strong>
                  <small>Software Engineering Project · 2026</small>
                </div>
              </section>

              <p className="docs-disclaimer">
                Veylix is a monitoring and learning platform. Monitoring results depend
                on endpoint accessibility, configured intervals, and the availability
                of its supporting services.
              </p>
            </div>
          )}

          <footer className="footer">
  <span>© 2026 Veylix. Built for reliability.</span>

  <span className={`footer-health health-text-${systemHealth.tone}`}>
    <span className="live-dot" />
    {systemHealth.footer}
    <span className="footer-divider">·</span>
    <span>System status</span>
  </span>
</footer>
        </div>
      </main>

      {modalOpen && (
        <div className="modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) closeServiceModal(); }}>
          <div className="modal-card">
            <div className="modal-heading"><div><span className="eyebrow">{editingService ? "UPDATE MONITOR" : "NEW MONITOR"}</span><h2>{editingService ? "Edit service" : "Add a service"}</h2><p>{editingService ? "Update the endpoint details and monitoring schedule." : "Connect an endpoint to your Veylix workspace."}</p></div><button className="modal-close" type="button" onClick={closeServiceModal} disabled={busy} aria-label="Close"><X size={18} /></button></div>
            <form onSubmit={editingService ? updateService : addService} className="modal-form">
              <label className="form-field"><span>Service name</span><input className="form-input" value={serviceName} onChange={(e) => setServiceName(e.target.value)} placeholder="e.g. Payments API" maxLength={100} required /></label>
              <label className="form-field"><span>Endpoint URL</span><input className="form-input" type="url" value={serviceUrl} onChange={(e) => setServiceUrl(e.target.value)} placeholder="https://api.example.com/health" required /></label>
              <label className="form-field"><span>Check interval</span><select className="form-input" value={intervalSeconds} onChange={(e) => setIntervalSeconds(e.target.value)}><option value="30">Every 30 seconds</option><option value="60">Every minute</option><option value="120">Every 2 minutes</option><option value="300">Every 5 minutes</option><option value="600">Every 10 minutes</option><option value="3600">Every hour</option></select></label>
              <div className="modal-actions"><button className="secondary-button" type="button" onClick={closeServiceModal} disabled={busy}>Cancel</button><button className="primary-button" type="submit" disabled={busy}>{busy ? (editingService ? "Saving…" : "Adding…") : editingService ? "Save changes" : <><Plus size={15} /> Add service</>}</button></div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

function MetricCard({ label, value, foot, icon, tone, suffix }: { label: string; value: string; foot: string; icon: ReactNode; tone: string; suffix?: string }) {
  return <div className="metric-card"><div className="metric-top"><span>{label}</span><div className={`metric-icon ${tone}`}>{icon}</div></div><div className="metric-value">{value}<span className="metric-sub">{suffix ? ` ${suffix}` : ""}</span></div><div className="metric-foot"><span className={`metric-indicator ${tone}`} />{foot}</div></div>;
}

function StatusBadge({ status }: { status: string }) {
  return <span className={`service-status ${statusClass(status)}`}><i />{statusLabel(status)}</span>;
}

function ServiceName({ service }: { service: MonitoredService }) {
  return <div className="service-name"><div className="service-symbol"><Command size={15} /></div><div><strong>{service.name}</strong><span>{service.url}</span></div></div>;
}

function ServicesPanel({ services, loading, onViewAll }: { services: MonitoredService[]; loading: boolean; onViewAll: () => void }) {
  return <section className="panel services-panel"><div className="panel-heading"><div><h2>Monitored services</h2><p>Current health and performance of your endpoints</p></div><button className="text-link" type="button" onClick={onViewAll}>View all <ArrowUpRight size={14} /></button></div><div className="table-wrap"><table><thead><tr><th>SERVICE</th><th>STATUS</th><th>UPTIME</th><th>RESPONSE TIME</th><th>LAST CHECK</th></tr></thead><tbody>{services.map((service) => <tr key={service.id}><td><ServiceName service={service} /></td><td><StatusBadge status={service.is_active ? service.status : "PAUSED"} /></td><td className="table-number">{formatUptime(service.uptime_percentage)}</td><td className="table-number">{service.latest_response_time_ms == null ? "—" : `${formatNumber(service.latest_response_time_ms)} ms`}</td><td className="last-check">{timeAgo(service.last_checked_at)}</td></tr>)}{!loading && services.length === 0 && <tr><td colSpan={5}><EmptyState icon={<Server size={20} />} title="No services yet" text="Add an endpoint to start monitoring." /></td></tr>}</tbody></table></div><div className="table-footer"><span>Showing {services.length} services</span><span><Wifi size={13} /> Live database data</span></div></section>;
}

function ServiceHealthAnalytics({ services, loading }: { services: MonitoredService[]; loading: boolean }) {
  const activeServices = services.filter((service) => service.is_active);
  const operational = activeServices.filter((service) => service.status === "UP").length;
  const degraded = activeServices.filter((service) => service.status === "DEGRADED").length;
  const down = activeServices.filter((service) => service.status === "DOWN").length;
  const unknown = activeServices.filter((service) => !["UP", "DEGRADED", "DOWN"].includes(service.status)).length;
  const totalActive = activeServices.length;
  const operationalPct = totalActive ? (operational / totalActive) * 100 : 0;
  const degradedPct = totalActive ? (degraded / totalActive) * 100 : 0;
  const downPct = totalActive ? (down / totalActive) * 100 : 0;
  const uptimeServices = activeServices.filter((service) => service.uptime_percentage != null && Number.isFinite(Number(service.uptime_percentage)));
  const rankedServices = [...uptimeServices].sort((a, b) => Number(b.uptime_percentage) - Number(a.uptime_percentage));
  const responseServices = activeServices.filter((service) => service.average_response_time_ms != null && Number.isFinite(Number(service.average_response_time_ms)));
  const slowestService = [...responseServices].sort((a, b) => Number(b.average_response_time_ms) - Number(a.average_response_time_ms))[0];

  const donutBackground = totalActive
    ? `conic-gradient(#29966b 0 ${operationalPct}%, #d99a42 ${operationalPct}% ${operationalPct + degradedPct}%, #c65f58 ${operationalPct + degradedPct}% ${operationalPct + degradedPct + downPct}%, #aab5ae ${operationalPct + degradedPct + downPct}% 100%)`
    : "conic-gradient(#e7ece7 0 100%)";

  return (
    <section className="analytics-grid" aria-label="Service health analytics">
      <article className="panel health-compare-panel">
        <div className="panel-heading">
          <div><h2>Service health comparison</h2><p>Uptime performance across monitored endpoints</p></div>
          <span className="analytics-period">LIVE DATA</span>
        </div>
        {loading ? <div className="analytics-empty">Loading service health…</div> : services.length === 0 ? (
          <div className="analytics-empty">Add a monitored service to see health comparisons.</div>
        ) : (
          <div className="health-bars-list">
            {services.slice(0, 6).map((service) => {
              const hasUptime = service.uptime_percentage != null && Number.isFinite(Number(service.uptime_percentage));
              const uptime = hasUptime ? Math.min(100, Math.max(0, Number(service.uptime_percentage))) : 0;
              const state = !service.is_active ? "paused" : service.status.toLowerCase();
              return (
                <div className="health-bar-row" key={service.id}>
                  <div className="health-bar-meta">
                    <div className="health-service-name"><span className={`health-state-dot ${state}`} /><strong title={service.name}>{service.name}</strong></div>
                    <strong className={`health-percent ${hasUptime ? state : "no-data"}`}>{hasUptime ? `${uptime.toFixed(1)}%` : "No data"}</strong>
                  </div>
                  <div className="health-track" role="img" aria-label={`${service.name}: ${hasUptime ? `${uptime.toFixed(1)} percent uptime` : "uptime data unavailable"}`}>
                    <div className={`health-fill ${state}`} style={{ width: `${uptime}%` }} />
                  </div>
                  <div className="health-bar-foot"><span>{!service.is_active ? "Paused" : statusLabel(service.status)}</span><span>{service.average_response_time_ms == null ? "—" : `${formatNumber(service.average_response_time_ms)} ms avg`}</span></div>
                </div>
              );
            })}
          </div>
        )}
        {services.length > 6 && <p className="analytics-footnote">Showing 6 of {services.length} services. View all in Monitored services.</p>}
      </article>

      <article className="panel health-distribution-panel">
        <div className="panel-heading"><div><h2>Health distribution</h2><p>Current state of active monitors</p></div><span className="analytics-period">NOW</span></div>
        {loading ? <div className="analytics-empty">Calculating service states…</div> : (
          <>
            <div className="distribution-content">
              <div className="health-donut" style={{ background: donutBackground }} role="img" aria-label={`${operational} operational, ${degraded} degraded, ${down} down and ${unknown} awaiting data`}>
                <div className="health-donut-center"><strong>{totalActive}</strong><span>ACTIVE</span></div>
              </div>
              <div className="distribution-legend">
                <div><i className="legend-operational" /><span>Operational</span><strong>{operational}</strong></div>
                <div><i className="legend-degraded" /><span>Degraded</span><strong>{degraded}</strong></div>
                <div><i className="legend-down" /><span>Down</span><strong>{down}</strong></div>
                <div><i className="legend-unknown" /><span>Awaiting data</span><strong>{unknown}</strong></div>
              </div>
            </div>
            {!totalActive && <p className="analytics-footnote">No active monitors to analyse yet.</p>}
          </>
        )}
      </article>

      <div className="analytics-insights">
        <div className="analytics-insight-card"><span className="insight-icon insight-best"><CheckCircle2 size={16} /></span><div><small>Best recorded uptime</small><strong>{rankedServices[0] ? `${rankedServices[0].name} · ${Number(rankedServices[0].uptime_percentage).toFixed(1)}%` : "Not enough data yet"}</strong></div></div>
        <div className="analytics-insight-card"><span className="insight-icon insight-slow"><Gauge size={16} /></span><div><small>Slowest active response · paused services excluded</small><strong>{slowestService ? `${slowestService.name} · ${formatNumber(slowestService.average_response_time_ms)} ms` : "Not enough data yet"}</strong></div></div>
      </div>
    </section>
  );
}

function IncidentRow({ incident, expanded = false }: { incident: Incident; expanded?: boolean }) {
  const recovering = incident.status === "RECOVERING";
  return <div className={`incident-item ${expanded ? "incident-expanded" : ""}`}><div className={`incident-symbol ${recovering ? "blue" : "yellow"}`}><AlertTriangle size={16} /></div><div className="incident-details"><strong>{incident.title}</strong><span>{incident.service_name}{incident.description ? ` · ${incident.description}` : ""}</span><small><Clock3 size={12} /> Started {timeAgo(incident.started_at)}{expanded ? ` · Updated ${dateTime(incident.updated_at)}` : ""}</small></div><StatusBadge status={incident.status} /></div>;
}

function EmptyState({ icon, title, text }: { icon: ReactNode; title: string; text: string }) {
  return <div className="empty-state"><div className="empty-state-icon">{icon}</div><strong>{title}</strong><span>{text}</span></div>;
}

function DocCard({ icon, title, text }: { icon: ReactNode; title: string; text: string }) {
  return <article className="doc-card"><div className="doc-icon">{icon}</div><h3>{title}</h3><p>{text}</p></article>;
}

export default function App() {
  const [user, setUser] = useState<AuthUser | null>(() => {
    const token = localStorage.getItem("veylix_token");
    const savedUser = localStorage.getItem("veylix_user");
    if (!token || !savedUser) return null;
    try { return JSON.parse(savedUser) as AuthUser; }
    catch { localStorage.removeItem("veylix_user"); localStorage.removeItem("veylix_token"); return null; }
  });

  function handleAuthenticated(authenticatedUser: AuthUser) {
    localStorage.setItem("veylix_user", JSON.stringify(authenticatedUser));
    setUser(authenticatedUser);
  }

  function handleLogout() {
    localStorage.removeItem("veylix_token");
    localStorage.removeItem("veylix_user");
    setUser(null);
  }

  return user ? <Dashboard user={user} onLogout={handleLogout} /> : <AuthPage onAuthenticated={handleAuthenticated} />;
}
