"use client";

import { FormEvent, useMemo, useState } from "react";
import { ArrowRight, CalendarClock, History, Phone, PhoneCall, ShoppingBag, TrendingUp, Users } from "lucide-react";
import { AgentAnalytics, type AgentAnalyticsData } from "@/components/agent-analytics";
import { DeskShell } from "@/components/app-header";
import { ActivityTimeline, CustomerActivity, CustomerDetailCard, DispositionForm, type OutcomeId } from "@/components/customer-detail-card";
import { DataTable } from "@/components/ui/data-table";
import { Button, CardHeader, Dropdown, Modal, PageHeader, StatCard, StatusBadge, ToastNotification } from "@/components/ui/primitives";
import { createClient } from "@/lib/supabase/client";
import { CurrentDate } from "@/components/ui/current-date";
import { formatIst, statusLabel } from "@/lib/format";
import { useDeskTab } from "@/lib/use-desk-tab";
import type { ActiveLead, AgentCallbackRow, AgentHistoryRow, AgentHome, DayMetrics } from "@/lib/types";

const agentTabs = [
  { id: "db", label: "Dashboard" },
  { id: "active", label: "Active" },
  { id: "history", label: "History" },
  { id: "callbacks", label: "Call Backs" },
] as const;
const agentTabIds = agentTabs.map((item) => item.id);

export function AgentDesk({
  initialTab,
  name,
  initialHome,
  dashboard,
  history,
  callbacks,
  analytics,
}: {
  initialTab: string;
  name: string;
  initialHome: AgentHome;
  dashboard: DayMetrics;
  history: AgentHistoryRow[];
  callbacks: AgentCallbackRow[];
  analytics: AgentAnalyticsData | null;
}) {
  const [analyticsData, setAnalyticsData] = useState(analytics);
  const supabase = useMemo(() => createClient(), []);
  const { tab, changeTab } = useDeskTab(initialTab, agentTabIds, "/agent");
  const [home, setHome] = useState(initialHome);
  const [lead, setLead] = useState<ActiveLead | null>(initialHome.active_lead);
  const [dashboardState, setDashboardState] = useState(dashboard);
  const [historyRows, setHistoryRows] = useState(history);
  const [callbackRows, setCallbackRows] = useState(callbacks);
  const [outcome, setOutcome] = useState<OutcomeId | "">("");
  const [remark, setRemark] = useState("");
  const [callbackAt, setCallbackAt] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(false);
  const [historyDetail, setHistoryDetail] = useState<AgentHistoryRow | null>(null);

  async function refreshHome() {
    const [homeResult, dashboardResult, historyResult, callbacksResult, analyticsResult] = await Promise.all([
      supabase.rpc("get_agent_home"),
      supabase.rpc("get_agent_dashboard"),
      supabase.rpc("get_agent_history"),
      supabase.rpc("get_agent_callbacks"),
      supabase.rpc("get_agent_analytics"),
    ]);
    setAnalyticsData(analyticsResult.error ? null : (analyticsResult.data as AgentAnalyticsData | null));
    if (homeResult.error || !homeResult.data) {
      setError(homeResult.error?.message ?? "Could not refresh the desk.");
      return;
    }
    const next = homeResult.data as AgentHome;
    setHome(next);
    setLead(next.active_lead);
    if (dashboardResult.data) setDashboardState(dashboardResult.data as DayMetrics);
    if (historyResult.data) setHistoryRows(historyResult.data as AgentHistoryRow[]);
    if (callbacksResult.data) setCallbackRows(callbacksResult.data as AgentCallbackRow[]);
  }

  async function fetchLead() {
    setPending(true);
    setError("");
    setMessage("");
    const { data, error: fetchError } = await supabase.rpc("fetch_lead");
    setPending(false);
    if (fetchError) {
      setError(fetchError.message);
      return;
    }
    if (data?.empty) {
      setLead(null);
      setMessage("No leads available.");
      await refreshHome();
      return;
    }
    setLead(data as ActiveLead);
    setOutcome("");
    setRemark("");
    await refreshHome();
  }

  async function setAvailable(nextAvailable: boolean) {
    setPending(true);
    setError("");
    const { error: presenceError } = await supabase.rpc("set_presence", {
      p_presence: nextAvailable ? "available" : "on_break",
    });
    setPending(false);
    if (presenceError) {
      setError(presenceError.message);
      return;
    }
    await refreshHome();
  }

  async function saveOutcome(event: FormEvent) {
    event.preventDefault();
    if (!outcome) {
      setError("Choose an outcome.");
      return;
    }
    if (outcome === "other" && !remark.trim()) {
      setError("Remark is required for Other.");
      return;
    }
    if (outcome === "callback" && !callbackAt) {
      setError("Choose a callback date and time.");
      return;
    }

    setPending(true);
    setError("");
    const { error: saveError } = await supabase.rpc("save_outcome", {
      p_outcome: outcome,
      p_remark: remark.trim(),
      p_idempotency_key: crypto.randomUUID(),
      p_callback_at: outcome === "callback" ? new Date(`${callbackAt}:00+05:30`).toISOString() : null,
    });
    setPending(false);
    if (saveError) {
      setError(saveError.message);
      return;
    }
    setLead(null);
    setOutcome("");
    setRemark("");
    setCallbackAt("");
    setMessage("Saved. You can fetch the next lead.");
    await refreshHome();
  }

  const notices = (
    <ToastNotification
      error={error}
      message={message}
      onDismissError={() => setError("")}
      onDismissMessage={() => setMessage("")}
    />
  );

  function renderContent() {
    if (tab === "db") {
      return (
        <>
          <PageHeader title="Dashboard" description={`Welcome back, ${name}`} actions={<CurrentDate />} />

          <section className="card flex flex-wrap items-center justify-between gap-3 px-4 py-3">
            <div className="flex min-w-0 items-center gap-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-brand-soft text-brand">
                <PhoneCall className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <h2 className="truncate text-sm font-semibold">{lead ? lead.customer_name || "Customer" : "No active lead"}</h2>
                  {lead ? <StatusBadge label="In Progress" /> : null}
                </div>
                <p className="mt-0.5 text-[13px] text-muted">
                  {lead
                    ? [lead.phone, lead.product].filter(Boolean).join(" · ")
                    : home.profile.presence === "on_break"
                      ? "You are on a break."
                      : "Open Active to fetch your next lead."}
                </p>
              </div>
            </div>
            <Button variant="primary" onClick={() => changeTab("active")}>
              {lead ? "Continue call" : "Go to Active"}
              <ArrowRight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            </Button>
          </section>

          <div className="kpi-grid">
            <StatCard icon={ShoppingBag} label="Orders" value={dashboardState.orders} hint={`New ${dashboardState.unique_orders} · Call Back ${dashboardState.callback_orders}`} />
            <StatCard icon={Phone} label="Calls" value={`${dashboardState.answered_calls} / ${dashboardState.total_calls}`} hint="Answered / Total" />
            <StatCard icon={TrendingUp} label="Conversion Rate" value={dashboardState.conversion == null ? "—" : `${dashboardState.conversion}%`} hint="Orders / handled leads" />
            <StatCard icon={CalendarClock} label="Call Backs" value={dashboardState.todays_callbacks + dashboardState.past_callbacks_done} hint={`Today ${dashboardState.todays_callbacks} · Past done ${dashboardState.past_callbacks_done}`} />
            <StatCard icon={Users} label="Handled Leads" value={dashboardState.handled_leads} hint={`New ${dashboardState.unique_leads} · Due Call Back ${dashboardState.callback_leads}`} />
          </div>

          <AgentAnalytics data={analyticsData} onData={setAnalyticsData} />
        </>
      );
    }

    if (tab === "history") {
      return (
        <>
          <PageHeader title="History" description="Your assigned leads and previous calls. All times are in IST." />
          <DataTable
            rows={historyRows}
            rowKey={(row, index) => `${row.lead_id}-${index}`}
            searchText={(row) => [row.name, row.phone, statusLabel(row.status)]}
            searchPlaceholder="Search history"
            filters={[
              { id: "type", label: "Lead types", value: (row) => row.lead_type === "Call Back" ? "Call Back" : "New" },
              { id: "status", label: "Statuses", value: (row) => statusLabel(row.status) },
            ]}
            emptyTitle="No call history"
            emptyDescription="Leads you work on will appear here."
            columns={[
              { id: "name", header: "Lead Name", sortValue: (row) => row.name || "Customer", cell: (row) => <button type="button" className="customer-link text-[13px]" onClick={() => setHistoryDetail(row)}>{row.name || "Customer"}</button> },
              { id: "phone", header: "Phone Number", cell: (row) => <span className="whitespace-nowrap">{row.phone}</span> },
              { id: "type", header: "Lead Type", sortValue: (row) => row.lead_type === "Call Back" ? "Call Back" : "New", cell: (row) => <StatusBadge label={row.lead_type === "Call Back" ? "Call Back" : "New"} /> },
              { id: "status", header: "Status", sortValue: (row) => statusLabel(row.status), cell: (row) => <StatusBadge label={statusLabel(row.status)} /> },
              {
                id: "timeline",
                header: "Call Timeline",
                sortValue: (row) => row.timeline?.length ? row.timeline[row.timeline.length - 1] : null,
                cell: (row) => (row.timeline ?? []).map((item) => formatIst(item)).join(" · ") || "—",
              },
              {
                id: "actions",
                header: "",
                align: "right",
                cell: (row) => (
                  <Dropdown label={`Actions for ${row.name || "Customer"}`}>
                    {(close) => (
                      <>
                        <button type="button" className="menu-item" onClick={() => { setHistoryDetail(row); close(); }}>
                          <History className="h-4 w-4" strokeWidth={1.75} /> View timeline
                        </button>
                        {row.phone ? <a className="menu-item" href={`tel:${row.phone}`}><Phone className="h-4 w-4" strokeWidth={1.75} /> Call customer</a> : null}
                      </>
                    )}
                  </Dropdown>
                ),
              },
            ]}
          />
          <Modal open={historyDetail !== null} onClose={() => setHistoryDetail(null)} title={historyDetail?.name || "Customer"} description={historyDetail ? `${historyDetail.phone} · ${statusLabel(historyDetail.status)}` : undefined}>
            {historyDetail ? (
              <ActivityTimeline
                items={(historyDetail.timeline ?? []).map((time, index) => ({ id: index, title: `Call ${index + 1}`, time }))}
                empty="No calls recorded for this lead."
              />
            ) : null}
          </Modal>
        </>
      );
    }

    if (tab === "callbacks") {
      return (
        <>
          <PageHeader title="Call Backs" description="Customers scheduled for a follow-up. All times are in IST." />
          <DataTable
            rows={callbackRows}
            rowKey={(row, index) => `${row.lead_id}-${index}`}
            searchText={(row) => [row.name, row.phone, row.reason]}
            searchPlaceholder="Search call backs"
            emptyTitle="No call backs"
            emptyDescription="Scheduled follow-ups will appear here."
            columns={[
              { id: "name", header: "Lead Name", sortValue: (row) => row.name || "Customer", cell: (row) => <span className="font-medium text-ink">{row.name || "Customer"}</span> },
              {
                id: "phone",
                header: "Phone Number",
                cell: (row) => row.phone ? (
                  <a
                    href={`tel:${row.phone.replace(/[^\d+]/g, "")}`}
                    className="inline-flex items-center gap-1.5 whitespace-nowrap text-brand hover:underline"
                    aria-label={`Call ${row.name || "customer"} at ${row.phone}`}
                  >
                    <Phone className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                    {row.phone}
                  </a>
                ) : "—",
              },
              { id: "first", header: "First Called", sortValue: (row) => row.first_called, cell: (row) => <span className="whitespace-nowrap">{formatIst(row.first_called)}</span> },
              { id: "reason", header: "Reason / Remark", cell: (row) => row.reason || "—" },
              { id: "callback", header: "Call Back Time & Date", sortValue: (row) => row.callback_at, cell: (row) => <span className="whitespace-nowrap">{formatIst(row.callback_at)}</span> },
            ]}
          />
        </>
      );
    }

    const fetchDisabled = pending || Boolean(lead) || home.profile.presence === "on_break";

    return (
      <>
        <PageHeader
          title="Active calls"
          description="Work with one customer at a time and save the result of each call."
          actions={
            <>
              <div className="inline-flex items-center gap-0.5 rounded-lg border border-line bg-surface p-0.5" role="group" aria-label="Availability">
                <button
                  type="button"
                  aria-pressed={home.profile.presence !== "on_break"}
                  disabled={pending}
                  onClick={() => {
                    if (home.profile.presence === "on_break") void setAvailable(true);
                  }}
                  className={`rounded-md px-3 py-1 text-xs font-medium transition-colors ${home.profile.presence !== "on_break" ? "bg-ok text-white" : "text-muted hover:text-ok"}`}
                >
                  Available
                </button>
                <button
                  type="button"
                  aria-pressed={home.profile.presence === "on_break"}
                  disabled={pending}
                  onClick={() => {
                    if (home.profile.presence !== "on_break") void setAvailable(false);
                  }}
                  className={`rounded-md px-3 py-1 text-xs font-medium transition-colors ${home.profile.presence === "on_break" ? "bg-danger text-white" : "text-muted hover:text-danger"}`}
                >
                  Break
                </button>
              </div>
            </>
          }
        />

        {lead ? (
          <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)] xl:gap-6">
            <div className="min-w-0 space-y-4">
              <CustomerDetailCard lead={lead} />
              <CustomerActivity lead={lead} />
            </div>
            <div className="min-w-0 lg:sticky lg:top-[72px]">
              <DispositionForm
                outcome={outcome}
                remark={remark}
                callbackAt={callbackAt}
                pending={pending}
                error={error}
                onOutcome={setOutcome}
                onRemark={setRemark}
                onCallbackAt={setCallbackAt}
                onSubmit={saveOutcome}
              />
            </div>
          </div>
        ) : (
          <div className="grid items-start gap-4 lg:grid-cols-3">
            <div className="flex min-w-0 flex-col gap-4 lg:col-span-2">
            <section className="card">
              <div className="flex flex-wrap items-center justify-between gap-4 p-5">
                <div className="flex min-w-0 flex-1 basis-64 items-start gap-3">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-brand-soft text-brand">
                    <PhoneCall className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                  </span>
                  <div>
                    <h2 className="text-sm font-semibold">{home.profile.presence === "on_break" ? "You are on a break" : "No active lead"}</h2>
                    <p className="mt-1 max-w-lg text-[13px] leading-5 text-muted">
                      {home.profile.presence === "on_break"
                        ? "Select Available when you are ready to continue calling."
                        : "Fetch one lead when you are ready to call. Due call backs and retries are assigned first."}
                    </p>
                  </div>
                </div>
                <Button variant="primary" onClick={fetchLead} disabled={fetchDisabled}>
                  <PhoneCall className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                  {pending ? "Fetching..." : "Fetch Lead"}
                </Button>
              </div>
            </section>
            <section className="card">
              <CardHeader title="Call history" actions={<Button variant="ghost" size="sm" onClick={() => changeTab("history")}>View all</Button>} />
              {historyRows.length === 0 ? (
                <p className="card-body text-[13px] text-muted">Leads you work on will appear here.</p>
              ) : (
                <ul className="divide-y divide-line">
                  {historyRows.slice(0, 5).map((row, index) => (
                    <li key={`${row.lead_id}-${index}`}>
                      <button type="button" onClick={() => setHistoryDetail(row)} className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-subtle">
                        <span className="flex min-w-0 flex-wrap items-baseline gap-x-3">
                          <span className="truncate text-[13px] font-medium text-ink">{row.name || "Customer"}</span>
                          <span className="text-xs text-muted tabular-nums">{row.phone}</span>
                        </span>
                        <StatusBadge label={statusLabel(row.status)} />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>
            </div>
            <section className="card">
              <CardHeader title="Upcoming call backs" actions={<Button variant="ghost" size="sm" onClick={() => changeTab("callbacks")}>View all</Button>} />
              <div className="card-body">
                {callbackRows.length === 0 ? (
                  <p className="text-[13px] text-muted">No call backs scheduled.</p>
                ) : (
                  <ul className="divide-y divide-line">
                    {callbackRows.slice(0, 5).map((row, index) => (
                      <li key={`${row.lead_id}-${index}`} className="py-3 first:pt-0 last:pb-0">
                        <p className="text-sm font-medium">{row.name || "Customer"}</p>
                        <p className="mt-0.5 text-xs text-muted">{formatIst(row.callback_at)}</p>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </section>
          </div>
        )}
      </>
    );
  }

  return (
    <DeskShell
      name={name}
      role="Agent"
      eyebrow="Agent desk"
      page={`agent-${tab}`}
      tabs={[...agentTabs]}
      currentTab={tab}
      onTabChange={changeTab}
    >
      {renderContent()}
      {notices}
    </DeskShell>
  );
}
