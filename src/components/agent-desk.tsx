"use client";

import { FormEvent, useMemo, useState } from "react";
import { AgentAnalytics, type AgentAnalyticsData } from "@/components/agent-analytics";
import { AppHeader } from "@/components/app-header";
import { createClient } from "@/lib/supabase/client";
import { formatIst, statusLabel } from "@/lib/format";
import { useDeskTab } from "@/lib/use-desk-tab";
import type {
  ActiveLead,
  AgentCallbackRow,
  AgentHistoryRow,
  AgentHome,
  DayMetrics,
} from "@/lib/types";

const agentTabs = [
  { id: "db", label: "Dashboard" },
  { id: "active", label: "Active" },
  { id: "history", label: "History" },
  { id: "callbacks", label: "Call Backs" },
] as const;
const agentTabIds = agentTabs.map((item) => item.id);

const outcomes = [
  { id: "order_confirmed", title: "Ordered" },
  { id: "no_answer", title: "Not Answered" },
  { id: "callback", title: "Call Back" },
  { id: "not_interested", title: "Not Interested" },
  { id: "other", title: "Other" },
] as const;

type OutcomeId = (typeof outcomes)[number]["id"];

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

  const header = (
    <AppHeader
      name={name}
      role="Agent"
      eyebrow="Agent desk"
      page={`agent-${tab}`}
      tabs={[...agentTabs]}
      currentTab={tab}
      onTabChange={changeTab}
    />
  );

  if (tab === "db") {
    return (
      <>
        {header}
        <main className="mx-auto w-full max-w-6xl space-y-3 px-5 py-6">
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            <Kpi label="Orders" value={String(dashboardState.orders)} hint={`New ${dashboardState.unique_orders} · Call Back ${dashboardState.callback_orders}`} />
            <Kpi label="Calls" value={`${dashboardState.answered_calls} / ${dashboardState.total_calls}`} hint="Answered / Total" />
            <Kpi label="Conversion Rate" value={dashboardState.conversion == null ? "—" : `${dashboardState.conversion}%`} />
            <Kpi label="Call Backs" value={String(dashboardState.todays_callbacks + dashboardState.past_callbacks_done)} hint={`Today ${dashboardState.todays_callbacks} · Past done ${dashboardState.past_callbacks_done}`} />
            <Kpi label="Handled Leads" value={String(dashboardState.handled_leads)} hint={`New ${dashboardState.unique_leads} · Due Call Back ${dashboardState.callback_leads}`} />
          </div>
          <AgentAnalytics data={analyticsData} onData={setAnalyticsData} />
        </main>
      </>
    );
  }

  if (tab === "history") {
    return (
      <>
        {header}
        <main className="mx-auto w-full max-w-6xl px-5 py-6">
          <Table
            headers={["Lead Name", "Phone Number", "Lead Type", "Status", "Call Timeline"]}
            rows={historyRows.map((row) => [
              row.name || "Customer",
              row.phone,
              row.lead_type === "Call Back" ? "Call Back" : "New",
              statusLabel(row.status),
              (row.timeline ?? []).map((item) => formatIst(item)).join(" · ") || "—",
            ])}
          />
        </main>
      </>
    );
  }

  if (tab === "callbacks") {
    return (
      <>
        {header}
        <main className="mx-auto w-full max-w-6xl px-5 py-6">
          <Table
            headers={["Lead Name", "Phone Number", "First Called", "Reason / Remark", "Call Back Time & Date"]}
            rows={callbackRows.map((row) => [
              row.name || "Customer",
              row.phone,
              formatIst(row.first_called),
              row.reason || "—",
              formatIst(row.callback_at),
            ])}
          />
        </main>
      </>
    );
  }

  const fetchDisabled = pending || Boolean(lead) || home.profile.presence === "on_break";

  return (
    <>
      {header}
    <main className="mx-auto w-full max-w-6xl space-y-5 px-5 py-6">
      <section className="rounded-[28px] border border-line bg-surface p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-sm font-semibold uppercase tracking-[0.16em] text-brand">Active</p>
            <h2 className="mt-1 font-[family-name:var(--font-display)] text-3xl">
              {lead ? lead.customer_name || "Customer" : "No active lead"}
            </h2>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <div className="inline-flex items-center gap-0.5 rounded-full border border-line bg-bg p-0.5" role="group" aria-label="Availability">
              <button
                type="button"
                aria-pressed={home.profile.presence !== "on_break"}
                disabled={pending}
                onClick={() => {
                  if (home.profile.presence === "on_break") void setAvailable(true);
                }}
                className={`rounded-full px-3 py-1 text-xs font-semibold ${home.profile.presence !== "on_break" ? "bg-green-600 text-white" : "text-muted hover:text-green-700"}`}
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
                className={`rounded-full px-3 py-1 text-xs font-semibold ${home.profile.presence === "on_break" ? "bg-red-600 text-white" : "text-muted hover:text-red-700"}`}
              >
                Break
              </button>
            </div>
            <button className="rounded-full bg-brand px-5 py-2 text-sm font-semibold text-white disabled:opacity-50" type="button" onClick={fetchLead} disabled={fetchDisabled}>
              Fetch Lead
            </button>
          </div>
        </div>

        {lead ? (
          <div className="mt-6 space-y-4">
            <LeadBadge lead={lead} />
            <div className="grid gap-3 sm:grid-cols-3">
              <Info label="Name" value={lead.customer_name || "Customer"} />
              <Info label="Phone Number" value={lead.phone ?? "—"} href={lead.phone ? `tel:${lead.phone}` : undefined} />
              <Info label="Product" value={lead.product || "—"} />
            </div>
          </div>
        ) : (
          <p className="mt-6 text-muted">Fetch one lead when you are ready to call.</p>
        )}
      </section>

      {lead ? (
        <form onSubmit={saveOutcome} className="rounded-[28px] border border-line bg-surface p-6">
          <h3 className="font-[family-name:var(--font-display)] text-2xl">Save status</h3>
          <div className="mt-5 grid gap-3 md:grid-cols-2">
            {outcomes.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setOutcome(item.id)}
                className={`rounded-2xl border px-4 py-3 text-left font-semibold ${
                  outcome === item.id ? "border-brand bg-[#e7f3f1]" : "border-line bg-white"
                }`}
              >
                {item.title}
              </button>
            ))}
          </div>
          {outcome === "callback" ? (
            <label className="mt-4 block text-sm font-semibold">
              Date & Time
              <input className="mt-2 w-full rounded-2xl border border-line px-4 py-3" type="datetime-local" value={callbackAt} onChange={(event) => setCallbackAt(event.target.value)} required />
            </label>
          ) : null}
          <label className="mt-4 block text-sm font-semibold">
            Remark {outcome === "other" ? "(required)" : "(optional)"}
            <textarea className="mt-2 min-h-24 w-full rounded-2xl border border-line px-4 py-3" value={remark} onChange={(event) => setRemark(event.target.value)} required={outcome === "other"} />
          </label>
          <button className="mt-5 rounded-2xl bg-ink px-5 py-3 font-semibold text-white disabled:opacity-50" type="submit" disabled={pending}>
            Save
          </button>
        </form>
      ) : null}

      {error ? <p className="rounded-2xl bg-[#f8e8e6] px-4 py-3 text-sm text-danger">{error}</p> : null}
      {message ? <p className="rounded-2xl bg-[#e5f4ec] px-4 py-3 text-sm text-ok">{message}</p> : null}
    </main>
    </>
  );
}

function LeadBadge({ lead }: { lead: ActiveLead }) {
  if (lead.lead_type === "CALL_BACK") {
    return (
      <div className="rounded-2xl bg-[#fff4e5] px-4 py-3 text-warn">
        <p className="font-semibold">CALL BACK</p>
        <p className="text-sm">{formatIst(lead.promised_callback_at)} · {lead.last_remark || "No last remark"}</p>
      </div>
    );
  }
  if (lead.lead_type === "RETRY") {
    return (
      <div className="rounded-2xl bg-[#f8e8e6] px-4 py-3 text-danger">
        <p className="font-semibold">RETRY (Attempt {Math.min(lead.attempt_count + 1, 3)}/3)</p>
        <p className="text-sm">Last attempt {formatIst(lead.last_attempt_at)}</p>
      </div>
    );
  }
  return (
    <div className="rounded-2xl bg-[#e7f3f1] px-4 py-3 text-brand">
      <p className="font-semibold">NEW LEAD</p>
    </div>
  );
}

function Kpi({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-[24px] border border-line bg-surface p-4">
      <p className="text-sm text-muted">{label}</p>
      <p className="mt-2 font-[family-name:var(--font-display)] text-3xl">{value}</p>
      {hint ? <p className="mt-1 text-xs text-muted">{hint}</p> : null}
    </div>
  );
}

function Info({ label, value, href }: { label: string; value: string; href?: string }) {
  return (
    <div className="rounded-2xl bg-bg px-4 py-3">
      <p className="text-xs font-semibold uppercase tracking-wide text-muted">{label}</p>
      {href ? <a className="mt-1 block text-lg font-semibold text-brand" href={href}>{value}</a> : <p className="mt-1 text-lg font-semibold">{value}</p>}
    </div>
  );
}

function Table({ headers, rows }: { headers: string[]; rows: string[][] }) {
  return (
    <div className="table-scroll rounded-[28px] border border-line bg-surface p-5">
      <table className="min-w-full text-left text-sm">
        <thead className="text-muted">
          <tr>{headers.map((header) => <th key={header} className="px-3 py-2 font-semibold">{header}</th>)}</tr>
        </thead>
        <tbody>
          {rows.length === 0 ? (
            <tr><td className="px-3 py-4 text-muted" colSpan={headers.length}>No records.</td></tr>
          ) : rows.map((row, index) => (
            <tr key={index} className="border-t border-line">
              {row.map((cell, cellIndex) => <td key={cellIndex} className="px-3 py-3">{cell}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
