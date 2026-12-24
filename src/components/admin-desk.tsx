"use client";

import { FormEvent, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { formatInr, formatIst, statusLabel } from "@/lib/format";
import type { AdminFollowup, AdminOverview, LeadRow } from "@/lib/types";

export function AdminDesk({
  overview,
  leads,
  followups,
}: {
  overview: AdminOverview;
  leads: LeadRow[];
  followups: AdminFollowup[];
}) {
  const supabase = useMemo(() => createClient(), []);
  const [query, setQuery] = useState("");
  const [overviewState, setOverviewState] = useState(overview);
  const [leadRows, setLeadRows] = useState(leads);
  const [followupRows, setFollowupRows] = useState(followups);
  const [toggleReason, setToggleReason] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(false);

  async function refreshOverview() {
    const { data, error: overviewError } = await supabase.rpc("get_admin_overview");
    if (overviewError || !data) {
      setError(overviewError?.message ?? "Could not refresh the admin overview.");
      return;
    }
    setOverviewState(data as AdminOverview);
  }

  async function searchLeads(event: FormEvent) {
    event.preventDefault();
    setPending(true);
    setError("");
    const { data, error: searchError } = await supabase.rpc("admin_search_leads", {
      p_query: query,
      p_limit: 20,
      p_offset: 0,
    });
    setPending(false);
    if (searchError) {
      setError(searchError.message);
      return;
    }
    setLeadRows(((data as { rows?: LeadRow[] })?.rows ?? []) as LeadRow[]);
  }

  async function addLead(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setPending(true);
    setError("");
    setMessage("");
    const { error: addError } = await supabase.rpc("admin_add_lead", {
      p_full_name: String(form.get("full_name") ?? ""),
      p_phone: String(form.get("phone") ?? ""),
      p_product: String(form.get("product") ?? ""),
      p_enquiry: String(form.get("enquiry") ?? ""),
      p_source: String(form.get("source") ?? "Admin"),
      p_language: String(form.get("language") ?? ""),
    });
    setPending(false);
    if (addError) {
      setError(addError.message);
      return;
    }
    event.currentTarget.reset();
    setMessage("Lead added and ready for fetch.");
    const { data } = await supabase.rpc("admin_search_leads", {
      p_query: "",
      p_limit: 20,
      p_offset: 0,
    });
    setLeadRows(((data as { rows?: LeadRow[] })?.rows ?? []) as LeadRow[]);
  }

  async function transfer(event: FormEvent<HTMLFormElement>, callbackId: number) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setPending(true);
    setError("");
    const { error: transferError } = await supabase.rpc("admin_transfer_callback", {
      p_callback_id: callbackId,
      p_to_agent: String(form.get("agent_id")),
      p_reason: String(form.get("reason") ?? ""),
    });
    setPending(false);
    if (transferError) {
      setError(transferError.message);
      return;
    }
    const { data } = await supabase.rpc("admin_list_followups");
    setFollowupRows((data as AdminFollowup[]) ?? []);
    setMessage("Follow-up transferred.");
  }

  async function setAgentActive(agentId: string, nextActive: boolean) {
    const reason = (toggleReason[agentId] ?? "").trim();
    if (!reason) {
      setError("Add a reason before changing agent access.");
      return;
    }
    setPending(true);
    setError("");
    setMessage("");
    const { error: toggleError } = await supabase.rpc("admin_set_agent_active", {
      p_agent_id: agentId,
      p_is_active: nextActive,
      p_reason: reason,
    });
    setPending(false);
    if (toggleError) {
      setError(toggleError.message);
      return;
    }
    setToggleReason((current) => ({ ...current, [agentId]: "" }));
    setMessage(nextActive ? "Agent activated." : "Agent deactivated. Unfinished work moved to admin review.");
    await refreshOverview();
  }

  return (
    <main className="mx-auto w-full max-w-6xl space-y-5 px-5 py-6">
      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        <Kpi label="Available leads" value={String(overviewState.kpis.available_leads)} />
        <Kpi label="Active assignments" value={String(overviewState.kpis.active_assignments)} />
        <Kpi label="Overdue callbacks" value={String(overviewState.kpis.overdue_callbacks)} hint="Live count" />
        <Kpi label="Orders today" value={String(overviewState.kpis.confirmed_orders)} />
        <Kpi label="Sales today" value={formatInr(overviewState.kpis.confirmed_sales)} />
      </section>

      <section className="rounded-[28px] border border-line bg-surface p-5">
        <h2 className="font-[family-name:var(--font-display)] text-2xl">Agent activity</h2>
        <p className="mt-1 text-sm text-muted">Today is shown in India Standard Time.</p>
        <div className="mt-4 overflow-x-auto">
          <table className="min-w-full text-left text-sm">
            <thead className="text-muted">
              <tr>
                <th className="px-3 py-2 font-semibold">Agent</th>
                <th className="px-3 py-2 font-semibold">Status</th>
                <th className="px-3 py-2 font-semibold">Current lead</th>
                <th className="px-3 py-2 font-semibold">Due now</th>
                <th className="px-3 py-2 font-semibold">Orders</th>
                <th className="px-3 py-2 font-semibold">Sales</th>
                <th className="px-3 py-2 font-semibold">Access</th>
              </tr>
            </thead>
            <tbody>
              {overviewState.agents.map((agent) => (
                <tr key={agent.id} className="border-t border-line">
                  <td className="px-3 py-3 font-semibold">{agent.full_name}</td>
                  <td className="px-3 py-3 capitalize">{statusLabel(agent.status)}</td>
                  <td className="px-3 py-3">{agent.current_lead_id ?? "—"}</td>
                  <td className="px-3 py-3">{agent.callbacks_due}</td>
                  <td className="px-3 py-3">{agent.orders_today}</td>
                  <td className="px-3 py-3">{formatInr(agent.sales_today)}</td>
                  <td className="px-3 py-3">
                    <div className="flex min-w-[16rem] flex-col gap-2">
                      <input
                        className="rounded-xl border border-line px-3 py-2"
                        value={toggleReason[agent.id] ?? ""}
                        onChange={(event) =>
                          setToggleReason((current) => ({
                            ...current,
                            [agent.id]: event.target.value,
                          }))
                        }
                        placeholder="Reason"
                      />
                      <button
                        className="rounded-full border border-line px-3 py-2 text-sm font-semibold disabled:opacity-50"
                        type="button"
                        disabled={pending}
                        onClick={() => setAgentActive(agent.id, !agent.is_active)}
                      >
                        {agent.is_active ? "Deactivate" : "Activate"}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="grid gap-5 lg:grid-cols-[0.9fr_1.1fr]">
        <form onSubmit={addLead} className="rounded-[28px] border border-line bg-surface p-5">
          <h2 className="font-[family-name:var(--font-display)] text-2xl">Add lead</h2>
          <p className="mt-1 text-sm text-muted">A valid Indian mobile and product are required.</p>
          <div className="mt-4 grid gap-3">
            <input className="rounded-2xl border border-line px-4 py-3" name="full_name" placeholder="Customer name" />
            <input className="rounded-2xl border border-line px-4 py-3" name="phone" placeholder="Mobile number" required />
            <input className="rounded-2xl border border-line px-4 py-3" name="product" placeholder="Product" required />
            <input className="rounded-2xl border border-line px-4 py-3" name="language" placeholder="Language" />
            <input className="rounded-2xl border border-line px-4 py-3" name="source" placeholder="Source" defaultValue="Admin" />
            <textarea className="min-h-24 rounded-2xl border border-line px-4 py-3" name="enquiry" placeholder="Enquiry" />
          </div>
          <button className="mt-4 rounded-2xl bg-brand px-4 py-3 font-semibold text-white" disabled={pending} type="submit">
            Add lead
          </button>
        </form>

        <div className="rounded-[28px] border border-line bg-surface p-5">
          <h2 className="font-[family-name:var(--font-display)] text-2xl">Lead directory</h2>
          <form onSubmit={searchLeads} className="mt-4 flex gap-2">
            <input
              className="w-full rounded-2xl border border-line px-4 py-3"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search phone or lead ID"
            />
            <button className="rounded-2xl border border-line px-4 py-3 font-semibold" type="submit">
              Search
            </button>
          </form>
          <ul className="mt-4 space-y-2">
            {leadRows.map((lead) => (
              <li key={lead.lead_id} className="rounded-2xl bg-bg px-4 py-3 text-sm">
                <p className="font-semibold">
                  Lead {lead.lead_id} · {lead.customer_name || "Customer"}
                </p>
                <p className="text-muted">
                  {lead.phone} · {lead.product} · {statusLabel(lead.status)}
                </p>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="rounded-[28px] border border-line bg-surface p-5">
        <h2 className="font-[family-name:var(--font-display)] text-2xl">Follow-ups</h2>
        <p className="mt-1 text-sm text-muted">Transfer overdue or unattended work with a reason. Due time stays the same.</p>
        <div className="mt-4 space-y-3">
          {followupRows.map((item) => (
            <form
              key={item.id}
              onSubmit={(event) => transfer(event, item.id)}
              className="rounded-2xl bg-bg p-4"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="font-semibold">
                    Lead {item.lead_id} · {item.customer_name || "Customer"}
                  </p>
                  <p className="text-sm text-muted">
                    {item.agent_name} · {formatIst(item.due_at)} · {item.overdue ? "Overdue" : "Open"}
                  </p>
                  <p className="mt-1 text-sm">{item.last_remark}</p>
                </div>
              </div>
              <div className="mt-3 grid gap-2 md:grid-cols-[1fr_1fr_auto]">
                <select className="rounded-2xl border border-line px-3 py-2" name="agent_id" defaultValue={item.agent_id}>
                  {overviewState.agents
                    .filter((agent) => agent.is_active)
                    .map((agent) => (
                      <option key={agent.id} value={agent.id}>
                        {agent.full_name}
                      </option>
                    ))}
                </select>
                <input className="rounded-2xl border border-line px-3 py-2" name="reason" placeholder="Transfer reason" required />
                <button className="rounded-2xl border border-line px-4 py-2 font-semibold" disabled={pending} type="submit">
                  Transfer
                </button>
              </div>
            </form>
          ))}
        </div>
      </section>

      {error ? <p className="rounded-2xl bg-[#f8e8e6] px-4 py-3 text-sm text-danger">{error}</p> : null}
      {message ? <p className="rounded-2xl bg-[#e5f4ec] px-4 py-3 text-sm text-ok">{message}</p> : null}
    </main>
  );
}

function Kpi({
  label,
  value,
  hint,
}: {
  label: string;
  value: string;
  hint?: string;
}) {
  return (
    <div className="rounded-[24px] border border-line bg-surface p-4">
      <p className="text-sm text-muted">{label}</p>
      <p className="mt-2 font-[family-name:var(--font-display)] text-3xl">{value}</p>
      {hint ? <p className="mt-1 text-xs text-muted">{hint}</p> : null}
    </div>
  );
}
