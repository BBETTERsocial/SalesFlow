"use client";

import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { CalendarClock, Download, RefreshCw, CheckCircle2, Eye, Phone, ShoppingBag, Timer, TrendingUp, UserPlus, Users } from "lucide-react";
import { AgentAnalytics, type AgentAnalyticsData } from "@/components/agent-analytics";
import { DeskShell } from "@/components/app-header";
import { DataTable } from "@/components/ui/data-table";
import { Button, CardHeader, Dropdown, Input, Modal, PageHeader, Segmented, Select, StatCard, StatusBadge, ToastNotification, Toggle, initials } from "@/components/ui/primitives";
import { createClient } from "@/lib/supabase/client";
import { CurrentDate } from "@/components/ui/current-date";
import { breakLabel } from "@/lib/breaks";
import { formatDuration, formatIst, formatIstTime, istToday, statusLabel } from "@/lib/format";
import { useDeskTab } from "@/lib/use-desk-tab";
import type { AdminAgentRow, AdminAgentsResponse, AdminCallbackRow, AdminDashboard, AdminLeadRow, AdminLeadsResponse, AgentLoginSession } from "@/lib/types";

const adminTabs = [
  { id: "db", label: "Dashboard" },
  { id: "agents", label: "Agents" },
  { id: "leads", label: "Leads" },
  { id: "callbacks", label: "Call Backs" },
] as const;
const adminTabIds = adminTabs.map((item) => item.id);

export function AdminDesk({
  initialTab,
  name,
  dashboard,
  agents,
  leads,
  callbacks,
  analytics,
  assigned,
  callbackScope,
  callbackDate,
  page,
}: {
  initialTab: string;
  name: string;
  dashboard: AdminDashboard;
  agents: AdminAgentsResponse;
  leads: AdminLeadsResponse;
  callbacks: AdminCallbackRow[];
  analytics: AgentAnalyticsData | null;
  assigned: boolean;
  callbackScope: string;
  callbackDate: string;
  page: number;
}) {
  const [analyticsData, setAnalyticsData] = useState(analytics);
  const supabase = useMemo(() => createClient(), []);
  const { tab, changeTab } = useDeskTab(initialTab, adminTabIds, "/admin");
  const [dashboardData, setDashboardData] = useState(dashboard);
  const [refreshing, setRefreshing] = useState(false);
  const dataVersion = useRef({ agents: 0, leads: 0, callbacks: 0 });
  const refreshLock = useRef(false);
  const [agentState, setAgentState] = useState(agents);
  const [leadState, setLeadState] = useState(leads);
  const [leadPage, setLeadPage] = useState(leads.page || 1);
  const [leadQuery, setLeadQuery] = useState("");
  const [leadAgentId, setLeadAgentId] = useState("");
  const [leadStatus, setLeadStatus] = useState("");
  const [leadProduct, setLeadProduct] = useState("");
  const appliedLeadQuery = useRef("");
  const [leadSearching, setLeadSearching] = useState(false);
  const [leadExporting, setLeadExporting] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [exportMode, setExportMode] = useState<"day" | "custom">("day");
  const [exportDate, setExportDate] = useState(istToday());
  const [exportFrom, setExportFrom] = useState(istToday());
  const [exportTo, setExportTo] = useState(istToday());
  const [callbackRows, setCallbackRows] = useState(callbacks);
  const [todayFollowUps, setTodayFollowUps] = useState<AdminCallbackRow[]>(
    callbackScope === "today" && !callbackDate ? callbacks : [],
  );
  const [assignedOnly, setAssignedOnly] = useState(assigned);
  const leadFilters = useRef({ assignedOnly, agentId: leadAgentId, status: leadStatus, product: leadProduct });
  leadFilters.current = { assignedOnly, agentId: leadAgentId, status: leadStatus, product: leadProduct };
  const [scope, setScope] = useState(callbackScope);
  const [date, setDate] = useState(callbackDate);
  const [agentPage, setAgentPage] = useState(page);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(false);
  const [leadDetail, setLeadDetail] = useState<AdminLeadRow | null>(null);

  useEffect(() => {
    if (callbackScope === "today" && !callbackDate) return;
    let cancelled = false;
    void supabase.rpc("get_admin_callbacks", { p_scope: "today", p_date: null }).then(({ data, error: callbacksError }) => {
      if (cancelled || callbacksError) return;
      setTodayFollowUps((data as AdminCallbackRow[]) ?? []);
    });
    return () => {
      cancelled = true;
    };
  }, [callbackDate, callbackScope, supabase]);

  useEffect(() => {
    if (tab !== "leads") return;
    if (leadState.total > 0 || leadState.rows.length > 0) return;
    void loadLeads(1, assignedOnly, "");
    // Load the first lead page when the Leads tab opens from the dashboard.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab]);

  useEffect(() => {
    if (tab !== "leads") return;
    if (leadQuery === appliedLeadQuery.current) return;
    const trimmed = leadQuery.trim();
    if (trimmed.length === 1 && !/^\d+$/.test(trimmed)) return;
    const timer = window.setTimeout(() => {
      appliedLeadQuery.current = leadQuery;
      const filters = leadFilters.current;
      void loadLeads(1, filters.assignedOnly, leadQuery, filters.agentId, filters.status, filters.product);
    }, 200);
    return () => window.clearTimeout(timer);
    // Search as the admin types. Filters reload immediately in their own handlers.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [leadQuery]);

  useEffect(() => {
    if (tab !== "db" && tab !== "agents") return;
    void refreshAgents(tab === "agents" ? agentPage : 1);
    const timer = window.setInterval(() => {
      void refreshAgents();
    }, 15000);
    return () => window.clearInterval(timer);
    // Keep today's clocks and current break names current on the admin desk.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, agentPage]);

  async function requireSession() {
    const { data } = await supabase.auth.getSession();
    if (data.session) return true;
    window.location.assign("/login");
    return false;
  }

  function sessionLost(message?: string) {
    if (!message || !/permission denied|jwt expired|invalid jwt|not signed in/i.test(message)) return false;
    window.location.assign("/login");
    return true;
  }

  async function refreshAgents(nextPage = agentPage) {
    if (!(await requireSession())) return;
    dataVersion.current.agents++;
    const dashboardView = tab === "db";
    const { data, error: agentsError } = await supabase.rpc("get_admin_agents", {
      p_page: dashboardView ? 1 : nextPage,
      p_limit: dashboardView ? 50 : 20,
    });
    if (agentsError || !data) {
      if (sessionLost(agentsError?.message)) return;
      setError(agentsError?.message ?? "Could not refresh agents.");
      return;
    }
    dataVersion.current.agents++;
    setAgentPage(nextPage);
    setAgentState(data as AdminAgentsResponse);
  }

  async function approve(id: string) {
    dataVersion.current.agents++;
    setPending(true);
    const { error: approveError } = await supabase.rpc("admin_approve_agent", { p_agent_id: id });
    setPending(false);
    if (approveError) {
      setError(approveError.message);
      return;
    }
    setMessage("Agent accepted.");
    await refreshAgents();
  }

  async function reject(id: string) {
    dataVersion.current.agents++;
    setPending(true);
    const { error: rejectError } = await supabase.rpc("admin_reject_agent", { p_agent_id: id });
    setPending(false);
    if (rejectError) {
      setError(rejectError.message);
      return;
    }
    setMessage("Agent rejected and removed.");
    await refreshAgents();
  }

  async function toggleAccess(id: string, nextActive: boolean) {
    dataVersion.current.agents++;
    setPending(true);
    const { error: toggleError } = await supabase.rpc("admin_set_agent_active", {
      p_agent_id: id,
      p_is_active: nextActive,
      p_reason: nextActive ? "Admin enabled agent access" : "Admin disabled agent access",
    });
    setPending(false);
    if (toggleError) {
      setError(toggleError.message);
      return;
    }
    await refreshAgents();
  }

  async function loadLeads(
    nextPage = leadPage,
    nextAssigned = assignedOnly,
    nextQuery = leadQuery,
    nextAgentId = leadAgentId,
    nextStatus = leadStatus,
    nextProduct = leadProduct,
  ) {
    const requestId = dataVersion.current.leads + 1;
    dataVersion.current.leads = requestId;
    const agentId = nextAssigned ? nextAgentId : "";
    setLeadSearching(true);
    const { data, error: leadsError } = await supabase.rpc("get_admin_leads", {
      p_assigned: nextAssigned,
      p_page: nextPage,
      p_limit: 20,
      p_query: nextQuery.trim() || null,
      p_agent_id: agentId || null,
      p_status: nextStatus || null,
      p_product: nextProduct || null,
    });
    if (requestId !== dataVersion.current.leads) return;
    setLeadSearching(false);
    if (leadsError || !data) {
      setError(leadsError?.message ?? "Could not load leads.");
      return;
    }
    setAssignedOnly(nextAssigned);
    setLeadPage(nextPage);
    appliedLeadQuery.current = nextQuery;
    setLeadAgentId(agentId);
    setLeadStatus(nextStatus);
    setLeadProduct(nextProduct);
    setLeadState(data as AdminLeadsResponse);
  }

  async function changeAssigned(nextAssigned: boolean) {
    setLeadStatus("");
    setLeadProduct("");
    const url = new URL(window.location.href);
    url.searchParams.set("tab", "leads");
    if (nextAssigned) url.searchParams.delete("assigned");
    else url.searchParams.set("assigned", "0");
    window.history.replaceState({ tab: "leads" }, "", `${url.pathname}${url.search}`);
    await loadLeads(1, nextAssigned, leadQuery, nextAssigned ? leadAgentId : "", "", "");
  }

  function openExport() {
    const today = istToday();
    setExportMode("day");
    setExportDate(today);
    setExportFrom(today);
    setExportTo(today);
    setExportOpen(true);
  }

  async function exportLeads() {
    if (leadExporting) return;
    const from = exportMode === "day" ? exportDate : exportFrom;
    const to = exportMode === "day" ? exportDate : exportTo;
    if (!from || !to) {
      setError(exportMode === "custom" ? "Choose a From date and a To date." : "Choose an export date.");
      return;
    }
    if (from > to) {
      setError("From date must be on or before To date.");
      return;
    }
    setLeadExporting(true);
    setError("");
    try {
      const params = new URLSearchParams({
        assigned: String(assignedOnly),
        query: leadQuery.trim(),
        agent: assignedOnly ? leadAgentId : "",
        status: leadStatus,
        product: leadProduct,
        from,
        to,
      });
      const response = await fetch(`/api/admin/leads/export?${params.toString()}`);
      if (!response.ok) {
        const payload = await response.json().catch(() => null) as { error?: string } | null;
        throw new Error(payload?.error || "Could not export leads.");
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      const rangeLabel = from === to ? from : `${from}-to-${to}`;
      link.href = url;
      link.download = assignedOnly ? `salesflow-leads-assigned-${rangeLabel}.csv` : `salesflow-leads-not-assigned-${rangeLabel}.csv`;
      link.click();
      URL.revokeObjectURL(url);
      setExportOpen(false);
      setMessage("Leads exported.");
    } catch (exportError) {
      setError(exportError instanceof Error ? exportError.message : "Could not export leads.");
    } finally {
      setLeadExporting(false);
    }
  }

  async function loadCallbacks(nextScope: string, nextDate: string) {
    dataVersion.current.callbacks++;
    setScope(nextScope);
    setDate(nextDate);
    const { data, error: callbacksError } = await supabase.rpc("get_admin_callbacks", {
      p_scope: nextScope,
      p_date: nextDate || null,
    });
    if (callbacksError) {
      setError(callbacksError.message);
      return;
    }
    dataVersion.current.callbacks++;
    const rows = (data as AdminCallbackRow[]) ?? [];
    setCallbackRows(rows);
    if (nextScope === "today" && !nextDate) setTodayFollowUps(rows);
  }

  async function refreshDashboard() {
    if (refreshLock.current) return;
    if (!(await requireSession())) return;
    refreshLock.current = true;
    setRefreshing(true);
    setError("");
    const versions = { ...dataVersion.current };
    try {
      const [dashboardResult, agentsResult, leadsResult, callbacksResult, todayCallbacksResult] = await Promise.all([
        supabase.rpc("get_admin_dashboard"),
        supabase.rpc("get_admin_agents", { p_page: tab === "db" ? 1 : agentPage, p_limit: tab === "db" ? 50 : 20 }),
        tab === "leads"
          ? supabase.rpc("get_admin_leads", {
            p_assigned: assignedOnly,
            p_page: leadPage,
            p_limit: 20,
            p_query: leadQuery || null,
            p_agent_id: assignedOnly && leadAgentId ? leadAgentId : null,
            p_status: leadStatus || null,
            p_product: leadProduct || null,
          })
          : Promise.resolve({ data: leadState, error: null }),
        supabase.rpc("get_admin_callbacks", { p_scope: scope, p_date: date || null }),
        supabase.rpc("get_admin_callbacks", { p_scope: "today", p_date: null }),
      ]);
      const errors: string[] = [];
      if (dashboardResult.error || !dashboardResult.data) {
        if (sessionLost(dashboardResult.error?.message)) return;
        errors.push(dashboardResult.error?.message ?? "Could not refresh dashboard.");
      } else {
        setDashboardData(dashboardResult.data as AdminDashboard);
      }
      if (versions.agents === dataVersion.current.agents) {
        if (agentsResult.error || !agentsResult.data) {
          if (sessionLost(agentsResult.error?.message)) return;
          errors.push(agentsResult.error?.message ?? "Could not refresh agents.");
        } else {
          setAgentState(agentsResult.data as AdminAgentsResponse);
        }
      }
      if (versions.leads === dataVersion.current.leads) {
        if (leadsResult.error) errors.push(leadsResult.error.message);
        else setLeadState(leadsResult.data as AdminLeadsResponse);
      }
      if (versions.callbacks === dataVersion.current.callbacks) {
        if (callbacksResult.error) errors.push(callbacksResult.error.message);
        else setCallbackRows((callbacksResult.data as AdminCallbackRow[]) ?? []);
      }
      if (todayCallbacksResult.error) errors.push(todayCallbacksResult.error.message);
      else setTodayFollowUps((todayCallbacksResult.data as AdminCallbackRow[]) ?? []);
      if (errors.length > 0) {
        setError(errors.join(" "));
      } else {
        setMessage("Dashboard refreshed.");
      }
    } catch {
      setError("Could not refresh dashboard. Please try again.");
    } finally {
      refreshLock.current = false;
      setRefreshing(false);
    }
  }

  function applyDate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formDate = String(new FormData(event.currentTarget).get("date") ?? "");
    void loadCallbacks("past", formDate);
  }

  function renderContent() {
    if (tab === "agents") {
      return (
        <>
          <PageHeader title="Agents" description="Manage team access, review signups, and track today's agent activity." />
          <section className="card">
            {agentState.pending.length === 0 ? (
              <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
                <h2 className="text-sm font-medium">Pending approvals</h2>
                <p className="flex items-center gap-2 text-[13px] text-muted">
                  <CheckCircle2 className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                  No pending signups.
                </p>
              </div>
            ) : (
              <>
            <CardHeader
              title="Pending approvals"
              description="New agents can access SalesFlow after an administrator approves them."
              actions={<span className="badge bg-amber-50 text-warn tabular-nums">{agentState.pending.length} pending</span>}
            />
              <ul className="divide-y divide-line">
                {agentState.pending.map((agent) => (
                  <li key={agent.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
                    <div className="flex min-w-0 items-center gap-3">
                      <span className="avatar">{initials(agent.full_name)}</span>
                      <div className="min-w-0">
                        <p className="text-sm font-medium">{agent.full_name}</p>
                        <p className="break-all text-xs text-muted">{agent.email} · {formatIst(agent.created_at)}</p>
                      </div>
                    </div>
                    <div className="flex gap-2">
                      <Button size="sm" variant="danger" disabled={pending} onClick={() => reject(agent.id)}>Reject</Button>
                      <Button size="sm" variant="primary" disabled={pending} onClick={() => approve(agent.id)}>Accept</Button>
                    </div>
                  </li>
                ))}
              </ul>
              </>
            )}
          </section>

          <DataTable
            title={<CardHeader title="Team members" description="Today's performance · IST" />}
            rows={agentState.rows}
            rowKey={(row) => row.id}
            searchText={(row) => [row.full_name, row.email]}
            searchPlaceholder="Search agents"
            filters={[{ id: "activity", label: "Activities", value: (row) => agentActivityLabel(row) }]}
            emptyTitle="No approved agents"
            serverPagination
            footer={
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-4 py-3 text-xs text-muted">
                <p>Page {agentPage} · {agentState.total} approved agents</p>
                <div className="flex gap-2">
                  {agentPage > 1 ? <Button size="sm" onClick={() => void refreshAgents(agentPage - 1)}>Previous</Button> : null}
                  {agentPage * 20 < agentState.total ? <Button size="sm" onClick={() => void refreshAgents(agentPage + 1)}>Next</Button> : null}
                </div>
              </div>
            }
            columns={[
              {
                id: "name", header: "Name", sortValue: (row) => row.full_name,
                cell: (row) => (
                  <div className="flex items-center gap-3">
                    <span className="avatar">{initials(row.full_name)}</span>
                    <div className="min-w-0">
                      <p className="whitespace-nowrap font-medium text-ink">{row.full_name}</p>
                      <p className="text-xs text-muted">{row.email}</p>
                    </div>
                  </div>
                ),
              },
              { id: "activity", header: "Activity", sortValue: (row) => agentActivityLabel(row), cell: (row) => <StatusBadge label={agentActivityLabel(row)} /> },
              { id: "login-sessions", header: "Login / Logout", sortValue: (row) => row.login_sessions?.[0]?.logged_in_at ?? "", cell: (row) => <LoginSessions sessions={row.login_sessions} /> },
              { id: "current-break", header: "Current Break", sortValue: (row) => currentBreakLabel(row), cell: (row) => <span className="whitespace-nowrap">{currentBreakLabel(row)}</span> },
              { id: "breaks-today", header: "Breaks Today", sortValue: (row) => breaksTaken(row), cell: (row) => <span className="whitespace-nowrap">{breaksTaken(row)}</span> },
              { id: "available", header: "Available", align: "right", sortValue: (row) => row.day_time?.available_seconds ?? 0, cell: (row) => <span className="whitespace-nowrap tabular-nums">{formatDuration(row.day_time?.available_seconds)}</span> },
              { id: "break", header: "Break Time", align: "right", sortValue: (row) => row.day_time?.break_seconds ?? 0, cell: (row) => <span className="whitespace-nowrap tabular-nums">{formatDuration(row.day_time?.break_seconds)}</span> },
              { id: "idle", header: "Idle", align: "right", sortValue: (row) => row.day_time?.idle_seconds ?? 0, cell: (row) => <span className={`whitespace-nowrap tabular-nums ${agentIsIdle(row) ? "font-medium text-danger" : ""}`}>{formatDuration(row.day_time?.idle_seconds)}</span> },
              { id: "today", header: "Today Leads", align: "right", sortValue: (row) => row.metrics.handled_leads, cell: (row) => row.metrics.handled_leads },
              { id: "assigned", header: "Assigned Leads", hint: "New | Call Back", align: "right", cell: (row) => <span className="whitespace-nowrap">{row.metrics.unique_leads} | {row.metrics.callback_leads}</span> },
              { id: "orders", header: "Orders", hint: "New | Call Back", align: "right", sortValue: (row) => row.metrics.orders, cell: (row) => <span className="whitespace-nowrap">{row.metrics.unique_orders} | {row.metrics.callback_orders}</span> },
              { id: "calls", header: "Calls", hint: "Answered / Total", align: "right", sortValue: (row) => row.metrics.total_calls, cell: (row) => <span className="whitespace-nowrap">{row.metrics.answered_calls} / {row.metrics.total_calls}</span> },
              { id: "callbacks", header: "Call Backs", hint: "Today | Past done", align: "right", cell: (row) => <span className="whitespace-nowrap">{row.metrics.todays_callbacks} | {row.metrics.past_callbacks_done}</span> },
              {
                id: "access", header: "Access", align: "right",
                cell: (row) => (
                  <Toggle
                    checked={row.is_active}
                    disabled={pending}
                    label={row.is_active ? `Disable access for ${row.full_name}` : `Enable access for ${row.full_name}`}
                    onChange={(nextActive) => void toggleAccess(row.id, nextActive)}
                  />
                ),
              },
            ]}
          />
        </>
      );
    }

    if (tab === "leads") {
      return (
        <>
          <PageHeader
            title="Leads"
            description="Track customer enquiries, assignments, and call progress. All times are in IST."
            actions={
              <Button onClick={openExport} disabled={leadExporting || leadSearching}>
                <Download className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                Export
              </Button>
            }
          />
          <DataTable
            compact
            rows={leadState.rows}
            rowKey={(row) => row.lead_id}
            serverPagination
            toolbar={
              <>
                <Segmented
                  className="segmented-lg"
                  label="Lead assignment"
                  value={assignedOnly ? "assigned" : "unassigned"}
                  options={[
                    { value: "assigned", label: "Assigned" },
                    { value: "unassigned", label: "Not Assigned" },
                  ]}
                  onChange={(value) => {
                    const nextAssigned = value === "assigned";
                    if (nextAssigned !== assignedOnly) void changeAssigned(nextAssigned);
                  }}
                />
                <Input
                  value={leadQuery}
                  placeholder="Search name, full phone, lead ID, or agent"
                  aria-label="Search leads"
                  onChange={(event) => setLeadQuery(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") void loadLeads(1, assignedOnly, leadQuery, leadAgentId, leadStatus, leadProduct);
                  }}
                />
                <Select
                  aria-label="Filter by agent"
                  className="!w-auto"
                  value={leadAgentId}
                  onChange={(event) => {
                    const nextAgentId = event.target.value;
                    setLeadAgentId(nextAgentId);
                    void loadLeads(1, nextAgentId ? true : assignedOnly, leadQuery, nextAgentId, leadStatus, leadProduct);
                  }}
                >
                  <option value="">All agents</option>
                  {agentState.rows.map((agent) => (
                    <option key={agent.id} value={agent.id}>{agent.full_name}</option>
                  ))}
                </Select>
                <Select
                  aria-label="Filter by status"
                  className="!w-auto"
                  value={leadStatus}
                  onChange={(event) => {
                    const nextStatus = event.target.value;
                    setLeadStatus(nextStatus);
                    void loadLeads(1, assignedOnly, leadQuery, leadAgentId, nextStatus, leadProduct);
                  }}
                >
                  <option value="">All statuses</option>
                  {(leadState.statuses ?? [])
                    .filter((status) => statusLabel(status) !== "Other")
                    .map((status) => (
                    <option key={status} value={status}>{statusLabel(status)}</option>
                  ))}
                </Select>
                <Select
                  aria-label="Filter by product"
                  className="!w-auto"
                  value={leadProduct}
                  onChange={(event) => {
                    const nextProduct = event.target.value;
                    setLeadProduct(nextProduct);
                    void loadLeads(1, assignedOnly, leadQuery, leadAgentId, leadStatus, nextProduct);
                  }}
                >
                  <option value="">All products</option>
                  {(leadState.products ?? []).map((product) => (
                    <option key={product} value={product}>{product}</option>
                  ))}
                </Select>
              </>
            }
            emptyTitle={assignedOnly ? "No assigned leads" : "No unassigned leads"}
            emptyDescription="Leads in this category will appear here."
            footer={
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-4 py-3 text-xs text-muted">
                <p>{leadSearching ? "Searching…" : `Page ${leadPage} · ${leadState.total} leads`}</p>
                <div className="flex gap-2">
                  {leadPage > 1 ? <Button size="sm" onClick={() => void loadLeads(leadPage - 1)}>Previous</Button> : null}
                  {leadPage * 20 < leadState.total ? <Button size="sm" onClick={() => void loadLeads(leadPage + 1)}>Next</Button> : null}
                </div>
              </div>
            }
            columns={[
              {
                id: "name", header: "Customer", sortValue: (row) => row.name || "Customer",
                cell: (row) => (
                  <div className="whitespace-nowrap">
                    <button type="button" className="customer-link block text-[13px] leading-5" onClick={() => setLeadDetail(row)}>{row.name || "Customer"}</button>
                    <span className="block text-xs leading-4 text-muted tabular-nums">{row.phone}</span>
                  </div>
                ),
              },
              { id: "product", header: "Product", sortValue: (row) => row.product, cell: (row) => <span className="whitespace-nowrap">{row.product || "—"}</span> },
              { id: "status", header: "Status", sortValue: (row) => statusLabel(row.status), cell: (row) => <StatusBadge label={statusLabel(row.status)} /> },
              { id: "reason", header: "Reason / Remark", cell: (row) => <span className="block min-w-28 max-w-64 truncate" title={row.reason || undefined}>{row.reason || "—"}</span> },
              { id: "assigned", header: "Assigned To", sortValue: (row) => row.assigned_to, cell: (row) => <span className="whitespace-nowrap">{row.assigned_to || "—"}</span> },
              { id: "start", header: "Start Time", sortValue: (row) => row.assigned_to ? row.assigned_start_at : null, cell: (row) => <span className="whitespace-nowrap">{row.assigned_to ? formatIst(row.assigned_start_at) : "—"}</span> },
              { id: "end", header: "End Time", sortValue: (row) => row.assigned_to && !row.assigned_in_progress ? row.assigned_end_at : null, cell: (row) => <span className="whitespace-nowrap">{row.assigned_to ? (row.assigned_in_progress ? <StatusBadge label="In Progress" /> : formatIst(row.assigned_end_at)) : "—"}</span> },
              { id: "callback", header: "Call Back", sortValue: (row) => row.callback_at, cell: (row) => <span className="whitespace-nowrap">{callbackDetails(row)}</span> },
              {
                id: "actions", header: "", align: "right", className: "sticky-action",
                cell: (row) => (
                  <Dropdown label={`Actions for ${row.name || "Customer"}`}>
                    {(close) => (
                      <button type="button" className="menu-item" onClick={() => { setLeadDetail(row); close(); }}>
                        <Eye className="h-4 w-4" strokeWidth={1.75} /> View lead details
                      </button>
                    )}
                  </Dropdown>
                ),
              },
            ]}
          />
          <Modal
            open={exportOpen}
            onClose={() => { if (!leadExporting) setExportOpen(false); }}
            title="Export leads"
            description={exportMode === "custom" ? "Choose From and To dates. Only leads from that IST range are exported." : "Choose a date. Only leads from that IST day are exported."}
          >
            <form
              className="space-y-4"
              onSubmit={(event) => {
                event.preventDefault();
                void exportLeads();
              }}
            >
              <Segmented
                label="Export date range"
                value={exportMode}
                onChange={(mode) => {
                  setExportMode(mode);
                  if (mode === "custom") {
                    setExportFrom(exportDate);
                    setExportTo(exportDate);
                  }
                }}
                options={[
                  { value: "day", label: "Single day" },
                  { value: "custom", label: "Custom" },
                ]}
              />
              {exportMode === "day" ? (
                <label className="block text-xs text-muted">
                  Date
                  <Input aria-label="Export date" className="mt-1" type="date" value={exportDate} onChange={(event) => setExportDate(event.target.value)} required />
                </label>
              ) : (
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="block text-xs text-muted">
                    From
                    <Input aria-label="Export from date" className="mt-1" type="date" value={exportFrom} onChange={(event) => setExportFrom(event.target.value)} required />
                  </label>
                  <label className="block text-xs text-muted">
                    To
                    <Input aria-label="Export to date" className="mt-1" type="date" value={exportTo} onChange={(event) => setExportTo(event.target.value)} required />
                  </label>
                </div>
              )}
              <div className="flex justify-end gap-2">
                <Button type="button" onClick={() => setExportOpen(false)} disabled={leadExporting}>Cancel</Button>
                <Button
                  type="submit"
                  variant="primary"
                  disabled={leadExporting || (exportMode === "day" ? !exportDate : !exportFrom || !exportTo)}
                  aria-busy={leadExporting}
                >
                  {leadExporting ? "Exporting..." : "Export"}
                </Button>
              </div>
            </form>
          </Modal>
          <Modal open={leadDetail !== null} onClose={() => setLeadDetail(null)} title={leadDetail?.name || "Customer"} description="Lead details · IST">
            {leadDetail ? (
              <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                {[
                  ["Phone Number", leadDetail.phone],
                  ["Product", leadDetail.product || "—"],
                  ["Status", statusLabel(leadDetail.status)],
                  ["Assigned To", leadDetail.assigned_to || "—"],
                  ["Start Time", leadDetail.assigned_to ? formatIst(leadDetail.assigned_start_at) : "—"],
                  ["End Time", leadDetail.assigned_to ? (leadDetail.assigned_in_progress ? "In Progress" : formatIst(leadDetail.assigned_end_at)) : "—"],
                  ["Call Back Details", callbackDetails(leadDetail)],
                  ["Reason / Remark", leadDetail.reason || "—"],
                ].map(([label, value]) => (
                  <div key={label}>
                    <dt className="text-xs text-muted">{label}</dt>
                    <dd className="mt-1 break-words text-sm font-medium">{value}</dd>
                  </div>
                ))}
              </dl>
            ) : null}
          </Modal>
        </>
      );
    }

    if (tab === "callbacks") {
      return (
        <>
          <PageHeader title="Call Backs" description="Monitor scheduled Call Backs and Not Answered retries across your team. All times are in IST." />
          <DataTable
            rows={callbackRows}
            rowKey={(row, index) => `${row.lead_id}-${row.callback_at}-${index}`}
            toolbar={
              <form className="flex flex-wrap items-center gap-2" onSubmit={applyDate}>
                <Segmented
                  label="Call back period"
                  value={scope}
                  options={[{ value: "today", label: "Today" }, { value: "past", label: "Past" }]}
                  onChange={(value) => void loadCallbacks(value, value === "today" ? "" : date)}
                />
                <Input aria-label="Callback date" className="!w-auto" type="date" name="date" defaultValue={date} />
                <Button type="submit">Apply date</Button>
              </form>
            }
            searchText={(row) => [row.name, row.phone, row.agent_name, row.reason, row.kind === "retry" ? "Not Answered" : "Call Back"]}
            searchPlaceholder="Search call backs"
            filters={[
              { id: "status", label: "Statuses", value: (row) => row.status },
              { id: "kind", label: "Types", value: (row) => row.kind === "retry" ? "Not Answered" : "Call Back" },
              { id: "agent", label: "Agents", value: (row) => row.agent_name },
            ]}
            emptyTitle="No call backs"
            emptyDescription="There are no scheduled Call Backs or Not Answered retries for the selected period."
            columns={[
              { id: "name", header: "Lead Name", sortValue: (row) => row.name || "Customer", cell: (row) => <span className="font-medium text-ink">{row.name || "Customer"}</span> },
              { id: "phone", header: "Phone Number", cell: (row) => <span className="whitespace-nowrap">{row.phone}</span> },
              { id: "kind", header: "Type", sortValue: (row) => row.kind === "retry" ? "Not Answered" : "Call Back", cell: (row) => <StatusBadge label={row.kind === "retry" ? "Not Answered" : "Call Back"} /> },
              { id: "agent", header: "Assigned Agent", sortValue: (row) => row.agent_name, cell: (row) => row.agent_name },
              { id: "when", header: "When to Call", sortValue: (row) => row.callback_at, cell: (row) => <span className="whitespace-nowrap">{formatIst(row.callback_at)}</span> },
              { id: "reason", header: "Reason / Remark", cell: (row) => row.reason || "—" },
              { id: "status", header: "Status", sortValue: (row) => row.status, cell: (row) => <StatusBadge label={row.status} /> },
            ]}
          />
        </>
      );
    }

    const todayCallBacks = todayFollowUps.filter((row) => row.kind !== "retry").length;
    const todayNotAnswered = todayFollowUps.filter((row) => row.kind === "retry").length;
    const availableAgentCount = agentState.rows.filter((agent) => agentActivityLabel(agent) === "Available").length;
    const breakAgentCount = agentState.rows.filter((agent) => agentOnBreak(agent)).length;

    return (
      <>
        <PageHeader
          title="Dashboard"
          description="Team sales and calling activity today"
          actions={
            <>
              <CurrentDate />
              <Button onClick={() => void refreshDashboard()} disabled={refreshing || pending} aria-busy={refreshing}>
                <RefreshCw className={refreshing ? "h-4 w-4 animate-spin" : "h-4 w-4"} strokeWidth={1.75} aria-hidden="true" />
                {refreshing ? "Refreshing..." : "Refresh"}
              </Button>
            </>
          }
        />

        {agentState.pending.length > 0 ? (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3">
            <p className="flex items-center gap-2 text-sm text-warn">
              <UserPlus className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              {agentState.pending.length} {agentState.pending.length === 1 ? "agent is" : "agents are"} waiting for approval.
            </p>
            <Button size="sm" onClick={() => changeTab("agents")}>Review approvals</Button>
          </div>
        ) : null}

        <div className="kpi-grid">
          <StatCard icon={ShoppingBag} label="Orders Today" value={dashboardData.orders_today} hint="Confirmed orders" />
          <StatCard icon={TrendingUp} label="Conversion Rate" value={dashboardData.conversion == null ? "—" : `${dashboardData.conversion}%`} hint="Orders / handled leads" />
          <StatCard icon={Users} label="Total Leads" value={dashboardData.total_leads} hint={`New ${dashboardData.unique_leads} · Call Back ${dashboardData.callback_leads}`} />
          <StatCard icon={Phone} label="New Lead Calls" value={dashboardData.unique_calls} hint="Calls to new leads" />
          <StatCard icon={CalendarClock} label="Call Backs" value={todayFollowUps.length} hint={`Call Back ${todayCallBacks} · Not Answered ${todayNotAnswered}`} />
          <StatCard icon={Users} label="Available Agents" value={availableAgentCount} hint={`${agentState.total} approved agents`} />
          <StatCard icon={Timer} label="On Break" value={breakAgentCount} hint="Agents currently on break" />
        </div>

        <AgentAnalytics
          data={analyticsData}
          onData={setAnalyticsData}
          rpcName="get_admin_analytics"
          description="Team calling activity and results"
        />
    </>
    );
  }

  return (
    <DeskShell
      name={name}
      role="Admin"
      eyebrow="Admin"
      page={`admin-${tab}`}
      tabs={adminTabs.map((item) => item.id === "agents" ? { ...item, badge: agentState.pending.length } : item)}
      currentTab={tab}
      onTabChange={changeTab}
    >
      {renderContent()}
      <ToastNotification
        error={error}
        message={message}
        onDismissError={() => setError("")}
        onDismissMessage={() => setMessage("")}
      />
    </DeskShell>
  );
}

function callbackDetails(row: AdminLeadRow) {
  if (!row.callback_at && (!row.callback_status || row.callback_status === "NONE")) return "—";
  return `${row.callback_status}${row.callback_at ? ` · ${formatIst(row.callback_at)}` : ""}`;
}

function agentOnBreak(agent: AdminAgentRow) {
  return Boolean(agent.is_active && agent.day_time?.presence === "on_break");
}

function agentIsIdle(agent: AdminAgentRow) {
  return Boolean(agent.is_active && !agentOnBreak(agent) && (agent.day_time?.idle_started_at || agent.activity === "Idle"));
}

function agentActivityLabel(agent: AdminAgentRow) {
  if (!agent.is_active) return "Disabled";
  if (agentOnBreak(agent)) return agent.day_time?.break_label || breakLabel(agent.day_time?.break_type) || agent.activity;
  return agent.activity || "Available";
}

function currentBreakLabel(agent: AdminAgentRow) {
  return agentOnBreak(agent) ? agent.day_time?.break_label || breakLabel(agent.day_time?.break_type) : "—";
}

function breaksTaken(agent: AdminAgentRow) {
  const used = agent.day_time?.breaks_used ?? [];
  return used.length > 0 ? used.map((item) => breakLabel(item)).join(", ") : "—";
}

function LoginSessions({ sessions }: { sessions?: AgentLoginSession[] }) {
  if (!sessions || sessions.length === 0) return <span>—</span>;
  return (
    <div className="flex flex-col gap-1">
      {sessions.map((session) => (
        <span key={session.id} className="whitespace-nowrap tabular-nums">
          {formatIstTime(session.logged_in_at)} – {session.logged_out_at ? formatIstTime(session.logged_out_at) : "Still logged in"}
        </span>
      ))}
    </div>
  );
}
