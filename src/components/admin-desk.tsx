"use client";

import { FormEvent, useMemo, useState } from "react";
import { AppHeader } from "@/components/app-header";
import { createClient } from "@/lib/supabase/client";
import { formatIst, statusLabel } from "@/lib/format";
import { useDeskTab } from "@/lib/use-desk-tab";
import type {
  AdminAgentsResponse,
  AdminCallbackRow,
  AdminDashboard,
  AdminLeadRow,
} from "@/lib/types";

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
  assigned,
  callbackScope,
  callbackDate,
  page,
}: {
  initialTab: string;
  name: string;
  dashboard: AdminDashboard;
  agents: AdminAgentsResponse;
  leads: AdminLeadRow[];
  callbacks: AdminCallbackRow[];
  assigned: boolean;
  callbackScope: string;
  callbackDate: string;
  page: number;
}) {
  const supabase = useMemo(() => createClient(), []);
  const { tab, changeTab } = useDeskTab(initialTab, adminTabIds, "/admin");
  const [agentState, setAgentState] = useState(agents);
  const [leadRows, setLeadRows] = useState(leads);
  const [callbackRows, setCallbackRows] = useState(callbacks);
  const [assignedOnly, setAssignedOnly] = useState(assigned);
  const [scope, setScope] = useState(callbackScope);
  const [date, setDate] = useState(callbackDate);
  const [agentPage, setAgentPage] = useState(page);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(false);

  async function refreshAgents(nextPage = agentPage) {
    const { data, error: agentsError } = await supabase.rpc("get_admin_agents", { p_page: nextPage, p_limit: 20 });
    if (agentsError || !data) {
      setError(agentsError?.message ?? "Could not refresh agents.");
      return;
    }
    setAgentPage(nextPage);
    setAgentState(data as AdminAgentsResponse);
  }

  async function approve(id: string) {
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

  async function toggleAssigned() {
    const next = !assignedOnly;
    setAssignedOnly(next);
    const { data, error: leadsError } = await supabase.rpc("get_admin_leads", { p_assigned: next });
    if (leadsError) {
      setError(leadsError.message);
      return;
    }
    setLeadRows((data as AdminLeadRow[]) ?? []);
  }

  async function loadCallbacks(nextScope: string, nextDate: string) {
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
    setCallbackRows((data as AdminCallbackRow[]) ?? []);
  }

  function applyDate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formDate = String(new FormData(event.currentTarget).get("date") ?? "");
    void loadCallbacks("past", formDate);
  }

  const header = (
    <AppHeader
      name={name}
      role="Admin"
      eyebrow="Admin"
      page={`admin-${tab}`}
      tabs={[...adminTabs]}
      currentTab={tab}
      onTabChange={changeTab}
    />
  );

  if (tab === "agents") {
    return (
      <>
        {header}
        <main className="mx-auto w-full max-w-6xl space-y-5 px-5 py-6">
          <section className="rounded-[28px] border border-line bg-surface p-5">
            <h2 className="font-[family-name:var(--font-display)] text-2xl">Pending Approvals</h2>
            <div className="mt-4 space-y-3">
              {agentState.pending.length === 0 ? <p className="text-sm text-muted">No pending signups.</p> : null}
              {agentState.pending.map((agent) => (
                <div key={agent.id} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-bg px-4 py-3">
                  <div>
                    <p className="font-semibold">{agent.full_name}</p>
                    <p className="text-sm text-muted">{agent.email}</p>
                  </div>
                  <div className="flex gap-2">
                    <button className="rounded-full bg-brand px-4 py-2 text-sm font-semibold text-white" type="button" disabled={pending} onClick={() => approve(agent.id)}>Accept</button>
                    <button className="rounded-full border border-line px-4 py-2 text-sm font-semibold" type="button" disabled={pending} onClick={() => reject(agent.id)}>Reject</button>
                  </div>
                </div>
              ))}
            </div>
          </section>
          <section className="table-scroll rounded-[28px] border border-line bg-surface p-5">
            <table className="min-w-full text-left text-sm">
              <thead className="text-muted">
                <tr>
                  <th className="px-3 py-2">Name</th>
                  <th className="px-3 py-2">Activity</th>
                  <th className="px-3 py-2">Today Leads</th>
                  <th className="px-3 py-2">Assigned Leads</th>
                  <th className="px-3 py-2">Orders</th>
                  <th className="px-3 py-2">Calls</th>
                  <th className="px-3 py-2">Call Backs</th>
                  <th className="px-3 py-2">Access Toggle</th>
                </tr>
              </thead>
              <tbody>
                {agentState.rows.map((agent) => (
                  <tr key={agent.id} className="border-t border-line">
                    <td className="px-3 py-3 font-semibold">{agent.full_name}</td>
                    <td className="px-3 py-3">{agent.activity}</td>
                    <td className="px-3 py-3">{agent.metrics.handled_leads}</td>
                    <td className="px-3 py-3">{agent.metrics.unique_leads} | {agent.metrics.callback_leads}</td>
                    <td className="px-3 py-3">{agent.metrics.unique_orders} | {agent.metrics.callback_orders}</td>
                    <td className="px-3 py-3">{agent.metrics.answered_calls} / {agent.metrics.total_calls}</td>
                    <td className="px-3 py-3">{agent.metrics.todays_callbacks} | {agent.metrics.past_callbacks_done}</td>
                    <td className="px-3 py-3">
                      <button className="rounded-full border border-line px-3 py-2 text-sm font-semibold" type="button" disabled={pending} onClick={() => toggleAccess(agent.id, !agent.is_active)}>
                        {agent.is_active ? "Disable" : "Enable"}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="mt-4 flex items-center justify-between text-sm">
              <p className="text-muted">
                Page {agentPage} · {agentState.total} approved agents
              </p>
              <div className="flex gap-2">
                {agentPage > 1 ? (
                  <button className="rounded-full border border-line px-3 py-2 font-semibold" type="button" onClick={() => void refreshAgents(agentPage - 1)}>
                    Previous
                  </button>
                ) : null}
                {agentPage * 20 < agentState.total ? (
                  <button className="rounded-full border border-line px-3 py-2 font-semibold" type="button" onClick={() => void refreshAgents(agentPage + 1)}>
                    Next
                  </button>
                ) : null}
              </div>
            </div>
          </section>
          {error ? <p className="text-sm text-danger">{error}</p> : null}
          {message ? <p className="text-sm text-ok">{message}</p> : null}
        </main>
      </>
    );
  }

  if (tab === "leads") {
    return (
      <>
        {header}
        <main className="mx-auto w-full max-w-6xl space-y-5 px-5 py-6">
          <div className="flex items-center justify-between rounded-[28px] border border-line bg-surface p-5">
            <p className="font-semibold">{assignedOnly ? "Assigned" : "Not Assigned"}</p>
            <button className="rounded-full border border-line px-4 py-2 text-sm font-semibold" type="button" onClick={() => void toggleAssigned()}>
              Assigned / Not Assigned
            </button>
          </div>
          <LeadTable rows={leadRows} />
          {error ? <p className="text-sm text-danger">{error}</p> : null}
          {message ? <p className="text-sm text-ok">{message}</p> : null}
        </main>
      </>
    );
  }

  if (tab === "callbacks") {
    return (
      <>
        {header}
        <main className="mx-auto w-full max-w-6xl space-y-5 px-5 py-6">
          <form className="flex flex-wrap gap-2 rounded-[28px] border border-line bg-surface p-5" onSubmit={applyDate}>
            <button className={`rounded-full px-4 py-2 text-sm font-semibold ${scope === "today" ? "bg-brand text-white" : "border border-line"}`} type="button" onClick={() => void loadCallbacks("today", "")}>Today</button>
            <button className={`rounded-full px-4 py-2 text-sm font-semibold ${scope === "past" ? "bg-brand text-white" : "border border-line"}`} type="button" onClick={() => void loadCallbacks("past", date)}>Past</button>
            <input className="rounded-2xl border border-line px-3 py-2" type="date" name="date" defaultValue={date} />
            <button className="rounded-full border border-line px-4 py-2 text-sm font-semibold" type="submit">Apply date</button>
          </form>
          <div className="table-scroll rounded-[28px] border border-line bg-surface p-5">
            <table className="min-w-full text-left text-sm">
              <thead className="text-muted">
                <tr>
                  <th className="px-3 py-2">Lead Name</th>
                  <th className="px-3 py-2">Phone Number</th>
                  <th className="px-3 py-2">Assigned Agent</th>
                  <th className="px-3 py-2">When to Call</th>
                  <th className="px-3 py-2">Reason / Remark</th>
                  <th className="px-3 py-2">Status</th>
                </tr>
              </thead>
              <tbody>
                {callbackRows.map((row) => (
                  <tr key={`${row.lead_id}-${row.callback_at}`} className="border-t border-line">
                    <td className="px-3 py-3">{row.name || "Customer"}</td>
                    <td className="px-3 py-3">{row.phone}</td>
                    <td className="px-3 py-3">{row.agent_name}</td>
                    <td className="px-3 py-3">{formatIst(row.callback_at)}</td>
                    <td className="px-3 py-3">{row.reason || "—"}</td>
                    <td className="px-3 py-3">{row.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </main>
      </>
    );
  }

  return (
    <>
      {header}
      <main className="mx-auto grid w-full max-w-6xl gap-3 px-5 py-6 sm:grid-cols-2 xl:grid-cols-3">
        <Kpi label="Total Orders Today" value={String(dashboard.orders_today)} />
        <Kpi label="Total Conversion Rate" value={dashboard.conversion == null ? "—" : `${dashboard.conversion}%`} />
        <Kpi label="Total Leads" value={String(dashboard.total_leads)} hint={`New ${dashboard.unique_leads} · Call Back ${dashboard.callback_leads}`} />
        <Kpi label="Total Calls (New)" value={String(dashboard.unique_calls)} />
        <Kpi label="Call Backs" value={String(dashboard.todays_callbacks + dashboard.past_callbacks_done)} hint={`Today ${dashboard.todays_callbacks} · Past done ${dashboard.past_callbacks_done}`} />
      </main>
    </>
  );
}

function LeadTable({ rows }: { rows: AdminLeadRow[] }) {
  return (
    <div className="table-scroll rounded-[28px] border border-line bg-surface p-5">
      <table className="min-w-full text-left text-sm">
        <thead className="text-muted">
          <tr>
            <th className="px-3 py-2">Name</th>
            <th className="px-3 py-2">Phone Number</th>
            <th className="px-3 py-2">Product</th>
            <th className="px-3 py-2">Status</th>
            <th className="px-3 py-2">Reason / Remark</th>
            <th className="px-3 py-2">Assigned To</th>
            <th className="px-3 py-2">Start Time</th>
            <th className="px-3 py-2">End Time</th>
            <th className="px-3 py-2">Call Back Details</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.lead_id} className="border-t border-line">
              <td className="px-3 py-3">{row.name || "Customer"}</td>
              <td className="px-3 py-3">{row.phone}</td>
              <td className="px-3 py-3">{row.product || "—"}</td>
              <td className="px-3 py-3">{statusLabel(row.status)}</td>
              <td className="px-3 py-3">{row.reason || "—"}</td>
              <td className="px-3 py-3">{row.assigned_to || "—"}</td>
              <td className="px-3 py-3">{row.assigned_to ? formatIst(row.assigned_start_at) : "—"}</td>
              <td className="px-3 py-3">{row.assigned_to ? (row.assigned_in_progress ? "In Progress" : formatIst(row.assigned_end_at)) : "—"}</td>
              <td className="px-3 py-3">{row.callback_status} {row.callback_at ? `· ${formatIst(row.callback_at)}` : ""}</td>
            </tr>
          ))}
        </tbody>
      </table>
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
