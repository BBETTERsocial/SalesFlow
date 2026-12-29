"use client";

import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { ArrowRight, CalendarClock, Clock3, History, Phone, PhoneCall, ShoppingBag, Timer, TrendingUp, Users } from "lucide-react";
import { AgentAnalytics, type AgentAnalyticsData } from "@/components/agent-analytics";
import { DeskShell } from "@/components/app-header";
import { ActivityTimeline, CustomerActivity, CustomerDetailCard, DispositionForm, type OutcomeId } from "@/components/customer-detail-card";
import { DataTable } from "@/components/ui/data-table";
import { Button, CardHeader, Dropdown, Modal, PageHeader, StatCard, StatusBadge, ToastNotification } from "@/components/ui/primitives";
import { createClient } from "@/lib/supabase/client";
import { CurrentDate } from "@/components/ui/current-date";
import { BREAK_OPTIONS, breakLabel } from "@/lib/breaks";
import { formatClock, formatDuration, formatIst, statusLabel } from "@/lib/format";
import { useDeskTab } from "@/lib/use-desk-tab";
import type { ActiveLead, AgentCallbackRow, AgentHistoryRow, AgentHome, BreakType, DayMetrics, DayTime } from "@/lib/types";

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
  const [lead, setLead] = useState<ActiveLead | null>(null);
  const [dashboardState, setDashboardState] = useState(dashboard);
  const [historyRows, setHistoryRows] = useState(history);
  const [callbackRows, setCallbackRows] = useState(callbacks);
  const [outcome, setOutcome] = useState<OutcomeId | "">("");
  const [remark, setRemark] = useState("");
  const [callbackAt, setCallbackAt] = useState("");
  const [orderRef, setOrderRef] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(false);
  const [historyDetail, setHistoryDetail] = useState<AgentHistoryRow | null>(null);
  const [breakPickerOpen, setBreakPickerOpen] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const [clockBase, setClockBase] = useState(() => Date.now());
  const missInFlight = useRef(false);
  const leadRevealed = useRef(false);

  function clearLeadForm() {
    setOutcome("");
    setRemark("");
    setCallbackAt("");
    setOrderRef("");
  }

  function hideLead() {
    leadRevealed.current = false;
    setLead(null);
    clearLeadForm();
  }

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  async function refreshHome() {
    const [homeResult, dashboardResult, historyResult, callbacksResult] = await Promise.all([
      supabase.rpc("get_agent_home"),
      supabase.rpc("get_agent_dashboard"),
      supabase.rpc("get_agent_history"),
      supabase.rpc("get_agent_callbacks"),
    ]);
    if (homeResult.error || !homeResult.data) {
      setError(homeResult.error?.message ?? "Could not refresh the desk.");
      return;
    }
    const next = homeResult.data as AgentHome;
    setHome(next);
    setClockBase(Date.now());
    if (leadRevealed.current) {
      if (next.active_lead) setLead(next.active_lead);
      else {
        hideLead();
        setMessage("Lead missed. Fetch a new lead when you are ready.");
      }
    } else {
      setLead(null);
    }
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
      hideLead();
      setMessage("No leads available.");
      await refreshHome();
      return;
    }
    leadRevealed.current = true;
    setLead(data as ActiveLead);
    clearLeadForm();
    await refreshHome();
  }

  async function startBreak(breakType: BreakType) {
    setPending(true);
    setError("");
    const { error: breakError } = await supabase.rpc("start_break", { p_break_type: breakType });
    setPending(false);
    if (breakError) {
      setError(breakError.message);
      return;
    }
    setBreakPickerOpen(false);
    await refreshHome();
  }

  async function endBreak() {
    setPending(true);
    setError("");
    const { error: breakError } = await supabase.rpc("end_break");
    setPending(false);
    if (breakError) {
      setError(breakError.message);
      return;
    }
    await refreshHome();
  }

  async function markMissed() {
    if (missInFlight.current) return;
    missInFlight.current = true;
    const { data, error: missError } = await supabase.rpc("miss_active_lead");
    if (missError) {
      missInFlight.current = false;
      setError(missError.message);
      return;
    }
    if (data?.missed) {
      hideLead();
      setMessage("Lead missed. Fetch a new lead when you are ready.");
      missInFlight.current = false;
      await refreshHome();
      return;
    }
    const { data: homeData } = await supabase.rpc("get_agent_home");
    missInFlight.current = false;
    if (homeData && !(homeData as AgentHome).active_lead) {
      hideLead();
      setMessage("Lead missed. Fetch a new lead when you are ready.");
      await refreshHome();
    }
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
    if (outcome === "order_confirmed" && !orderRef.trim()) {
      setError("Enter the order ID.");
      return;
    }

    setPending(true);
    setError("");
    const { data: saveData, error: saveError } = await supabase.rpc("save_outcome", {
      p_outcome: outcome,
      p_remark: remark.trim(),
      p_idempotency_key: crypto.randomUUID(),
      p_callback_at: outcome === "callback" ? new Date(`${callbackAt}:00+05:30`).toISOString() : null,
      p_order_ref: outcome === "order_confirmed" ? orderRef.trim() : null,
    });
    setPending(false);
    if (saveError) {
      setError(saveError.message);
      return;
    }
    if (saveData?.missed) {
      hideLead();
      setMessage("Lead missed. Fetch a new lead when you are ready.");
      await refreshHome();
      return;
    }
    hideLead();
    setMessage(outcome === "order_confirmed" ? `Saved. Order ID ${orderRef.trim()} is kept.` : "Saved. You can fetch the next lead.");
    await refreshHome();
  }

  const dayTime: DayTime = home.day_time ?? {
    available_seconds: 0,
    break_seconds: 0,
    idle_seconds: 0,
    presence: home.profile.presence,
    break_type: home.profile.break_type ?? null,
    break_label: breakLabel(home.profile.break_type),
    break_started_at: home.profile.break_started_at ?? null,
    break_allowed_seconds: null,
    idle_started_at: home.profile.idle_started_at ?? null,
    breaks_used: [],
  };
  const onBreak = home.profile.presence === "on_break";
  const liveElapsed = Math.max(0, Math.floor((now - clockBase) / 1000));
  const liveDayTime: DayTime = {
    ...dayTime,
    available_seconds: dayTime.available_seconds + (!onBreak && !home.profile.idle_started_at ? liveElapsed : 0),
    break_seconds: dayTime.break_seconds + (onBreak ? liveElapsed : 0),
    idle_seconds: dayTime.idle_seconds + (!onBreak && home.profile.idle_started_at ? liveElapsed : 0),
  };
  const breakStarted = dayTime.break_started_at ? new Date(dayTime.break_started_at).getTime() : null;
  const breakElapsed = breakStarted ? Math.max(0, Math.floor((now - breakStarted) / 1000)) : 0;
  const breakAllowed = dayTime.break_allowed_seconds ?? 0;
  const breakExceeded = onBreak && breakAllowed > 0 && breakElapsed > breakAllowed;
  const breakRemaining = Math.max(0, breakAllowed - breakElapsed);
  const submitBy = lead?.submit_by ? new Date(lead.submit_by).getTime() : lead ? new Date(lead.assigned_at).getTime() + 5 * 60 * 1000 : null;
  const submitRemaining = submitBy ? Math.ceil((submitBy - now) / 1000) : null;
  const submitExpired = Boolean(lead) && submitRemaining != null && submitRemaining <= 0;

  useEffect(() => {
    if (!lead) return;
    const assignmentId = lead.assignment_id;
    let cancelled = false;
    const timer = window.setInterval(() => {
      if (cancelled || !leadRevealed.current) return;
      void supabase.rpc("get_agent_home").then(({ data }) => {
        if (cancelled || !leadRevealed.current) return;
        const next = data as AgentHome | null;
        if (!next) return;
        setHome(next);
        if (!next.active_lead || next.active_lead.assignment_id !== assignmentId) {
          hideLead();
          setMessage("Lead missed. Fetch a new lead when you are ready.");
          void refreshHome();
        }
      });
    }, 2000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
    // Poll while this assignment is on screen so a server-side miss clears the desk.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lead?.assignment_id]);

  useEffect(() => {
    if (!submitExpired || pending) return;
    void markMissed();
    const timer = window.setInterval(() => {
      void markMissed();
    }, 1000);
    const onVisible = () => {
      if (document.visibilityState === "visible") void markMissed();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
    // Keep asking until the server closes the overdue assignment.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lead?.assignment_id, submitExpired, pending]);

  const notices = (
    <ToastNotification
      error={error}
      message={message}
      onDismissError={() => setError("")}
      onDismissMessage={() => setMessage("")}
    />
  );

  const breakBanner = onBreak ? (
    <section className="break-timer" data-exceeded={breakExceeded ? "true" : "false"} aria-live="polite">
      <div>
        <p className="text-sm font-semibold">{dayTime.break_label || breakLabel(home.profile.break_type)}</p>
        <p className="mt-1 text-[13px] text-muted">
          {breakExceeded ? "Exceeded time for this break" : "Time remaining on this break"}
        </p>
      </div>
      <p className={`break-timer-clock ${breakExceeded ? "text-danger" : "text-ink"}`}>
        {breakExceeded ? `+${formatClock(breakElapsed - breakAllowed)}` : formatClock(breakRemaining)}
      </p>
      <Button variant="primary" disabled={pending} onClick={() => void endBreak()}>
        End break
      </Button>
    </section>
  ) : null;

  const timeCards = (
    <div className="grid gap-3 sm:grid-cols-3">
      <StatCard icon={Clock3} label="Available time" value={formatDuration(liveDayTime.available_seconds)} hint="Today · not on break" />
      <StatCard icon={Timer} label="Break time" value={formatDuration(liveDayTime.break_seconds)} hint="Today · all breaks" />
      <StatCard icon={Users} label="Idle time" value={formatDuration(liveDayTime.idle_seconds)} hint="Missed leads until next fetch" />
    </div>
  );

  function renderContent() {
    if (tab === "db") {
      return (
        <>
          <PageHeader title="Dashboard" description={`Welcome back, ${name}`} actions={<CurrentDate />} />
          {timeCards}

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
                    : onBreak
                      ? `You are on ${dayTime.break_label || "a break"}.`
                      : home.profile.idle_started_at
                        ? "Lead missed. Fetch a new lead to end idle time."
                        : home.active_lead
                          ? "Open Active and click Fetch Lead to show the current call."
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
          <PageHeader title="Call Backs" description="Scheduled Call Backs and Not Answered retries. All times are in IST." />
          <DataTable
            rows={callbackRows}
            rowKey={(row, index) => `${row.lead_id}-${index}`}
            searchText={(row) => [row.name, row.phone, row.reason, row.kind === "retry" ? "Not Answered" : "Call Back"]}
            searchPlaceholder="Search call backs"
            filters={[
              { id: "kind", label: "Types", value: (row) => row.kind === "retry" ? "Not Answered" : "Call Back" },
            ]}
            emptyTitle="No call backs"
            emptyDescription="Scheduled Call Backs and Not Answered retries will appear here."
            columns={[
              { id: "name", header: "Lead Name", sortValue: (row) => row.name || "Customer", cell: (row) => <span className="font-medium text-ink">{row.name || "Customer"}</span> },
              { id: "kind", header: "Type", sortValue: (row) => row.kind === "retry" ? "Not Answered" : "Call Back", cell: (row) => <StatusBadge label={row.kind === "retry" ? "Not Answered" : "Call Back"} /> },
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

    const fetchDisabled = pending || Boolean(lead) || onBreak;
    const holdingLead = Boolean(lead || home.active_lead);

    return (
      <>
        <PageHeader
          title="Active calls"
          description="Work with one customer at a time and save the result within 5 minutes."
          actions={
            <>
              <div className="inline-flex items-center gap-0.5 rounded-lg border border-line bg-surface p-0.5" role="group" aria-label="Availability">
                <button
                  type="button"
                  aria-pressed={!onBreak}
                  disabled={pending}
                  onClick={() => {
                    if (onBreak) void endBreak();
                  }}
                  className={`rounded-md px-3 py-1 text-xs font-medium transition-colors ${!onBreak ? "bg-ok text-white" : "text-muted hover:text-ok"}`}
                >
                  Available
                </button>
                <button
                  type="button"
                  aria-pressed={onBreak}
                  disabled={pending || holdingLead}
                  onClick={() => {
                    if (!onBreak) setBreakPickerOpen(true);
                  }}
                  className={`rounded-md px-3 py-1 text-xs font-medium transition-colors ${onBreak ? "bg-danger text-white" : "text-muted hover:text-danger"}`}
                >
                  {onBreak ? dayTime.break_label || "Break" : "Break"}
                </button>
              </div>
            </>
          }
        />
        {timeCards}

        {lead ? (
          <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)] xl:gap-6">
            <div className="min-w-0 space-y-4">
              <section className="card flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                <div>
                  <p className="text-sm font-semibold">Submit result</p>
                  <p className="mt-0.5 text-[13px] text-muted">
                  {submitExpired ? "Time is up. This lead is being marked missed." : "Save within 5 minutes or this lead is marked missed."}
                </p>
                </div>
                <p className={`lead-deadline text-2xl font-semibold ${submitRemaining != null && submitRemaining <= 60 ? "text-danger" : "text-ink"}`}>
                  {formatClock(Math.max(0, submitRemaining ?? 0))}
                </p>
              </section>
              <CustomerDetailCard lead={lead} />
              <CustomerActivity lead={lead} />
            </div>
            <div className="min-w-0 lg:sticky lg:top-[72px]">
              <DispositionForm
                outcome={outcome}
                remark={remark}
                callbackAt={callbackAt}
                orderRef={orderRef}
                pending={pending || submitExpired}
                error={error}
                onOutcome={setOutcome}
                onRemark={setRemark}
                onCallbackAt={setCallbackAt}
                onOrderRef={setOrderRef}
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
                    <h2 className="text-sm font-semibold">{onBreak ? `You are on ${dayTime.break_label || "a break"}` : home.profile.idle_started_at ? "Lead missed" : home.active_lead ? "Lead ready" : "No active lead"}</h2>
                    <p className="mt-1 max-w-lg text-[13px] leading-5 text-muted">
                      {onBreak
                        ? "End the break when you are ready to continue calling."
                        : home.profile.idle_started_at
                          ? "This lead was missed after 5 minutes. Fetch a new lead to end idle time. The missed lead waits 1 hour before another agent can take it."
                          : home.active_lead
                            ? "Click Fetch Lead to show this call. Save the result within 5 minutes."
                            : "Click Fetch Lead when you are ready to call. Save the result within 5 minutes."}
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
                  <p className="text-[13px] text-muted">No Call Backs or Not Answered retries scheduled.</p>
                ) : (
                  <ul className="divide-y divide-line">
                    {callbackRows.slice(0, 5).map((row, index) => (
                      <li key={`${row.lead_id}-${index}`} className="py-3 first:pt-0 last:pb-0">
                        <p className="text-sm font-medium">{row.name || "Customer"}</p>
                        <p className="mt-0.5 text-xs text-muted">{row.kind === "retry" ? "Not Answered" : "Call Back"} · {formatIst(row.callback_at)}</p>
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
      {breakBanner}
      {renderContent()}
      <Modal
        open={breakPickerOpen}
        onClose={() => setBreakPickerOpen(false)}
        title="Choose a break"
        description="Each break can be taken once today. The timer starts when you select it."
      >
        <ul className="divide-y divide-line">
          {BREAK_OPTIONS.map((option) => {
            const used = dayTime.breaks_used?.includes(option.id);
            return (
              <li key={option.id} className="flex items-center justify-between gap-3 py-3">
                <div>
                  <p className="text-sm font-medium">{option.label}</p>
                  <p className="text-xs text-muted">{option.minutes} minutes</p>
                </div>
                <Button size="sm" variant="primary" disabled={pending || used} onClick={() => void startBreak(option.id)}>
                  {used ? "Used today" : "Start"}
                </Button>
              </li>
            );
          })}
        </ul>
      </Modal>
      {notices}
    </DeskShell>
  );
}
