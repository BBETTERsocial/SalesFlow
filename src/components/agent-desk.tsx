"use client";

import { FormEvent, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { formatInr, formatIst, outcomeLabel } from "@/lib/format";
import type { ActiveLead, AgentHome, Followup } from "@/lib/types";

const outcomes = [
  { id: "callback", title: "Callback", hint: "Customer asked to be called later" },
  { id: "order_confirmed", title: "Order confirmed", hint: "Sale is closed with an order reference" },
  { id: "no_answer", title: "No answer", hint: "Retry is scheduled automatically" },
  { id: "not_interested", title: "Not interested", hint: "Close the lead with a reason" },
  { id: "wrong_number", title: "Wrong number", hint: "Remove this phone from the queue" },
  { id: "other", title: "Others", hint: "Save a different result and close the lead" },
] as const;

type OutcomeId = (typeof outcomes)[number]["id"];

export function AgentDesk({ initialHome }: { initialHome: AgentHome }) {
  const supabase = useMemo(() => createClient(), []);
  const [home, setHome] = useState(initialHome);
  const [lead, setLead] = useState<ActiveLead | null>(initialHome.active_lead);
  const [outcome, setOutcome] = useState<OutcomeId | "">("");
  const [remark, setRemark] = useState("");
  const [callbackAt, setCallbackAt] = useState("");
  const [product, setProduct] = useState(initialHome.active_lead?.product ?? "");
  const [quantity, setQuantity] = useState("1");
  const [amount, setAmount] = useState("");
  const [orderRef, setOrderRef] = useState("");
  const [doNotContact, setDoNotContact] = useState(false);
  const [saveKey, setSaveKey] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  async function refreshHome() {
    const { data, error: homeError } = await supabase.rpc("get_agent_home");
    if (homeError || !data) {
      setError(homeError?.message ?? "Could not refresh the desk.");
      return;
    }
    const next = data as AgentHome;
    setHome(next);
    setLead(next.active_lead);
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
    setProduct((data as ActiveLead).product);
    setOutcome("");
    setRemark("");
    setSaveKey("");
    await refreshHome();
  }

  async function toggleBreak() {
    setPending(true);
    setError("");
    const nextPresence = home.profile.presence === "on_break" ? "available" : "on_break";
    const { error: presenceError } = await supabase.rpc("set_presence", {
      p_presence: nextPresence,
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
    if (!remark.trim()) {
      setError("Add a remark before saving.");
      return;
    }

    const key = saveKey || crypto.randomUUID();
    setSaveKey(key);
    setPending(true);
    setError("");
    setMessage("");

    const { error: saveError } = await supabase.rpc("save_outcome", {
      p_outcome: outcome,
      p_remark: remark.trim(),
      p_idempotency_key: key,
      p_callback_at:
        outcome === "callback" && callbackAt
          ? new Date(`${callbackAt}:00+05:30`).toISOString()
          : null,
      p_product: outcome === "order_confirmed" ? product : null,
      p_quantity: outcome === "order_confirmed" ? Number(quantity) : null,
      p_amount_inr: outcome === "order_confirmed" ? Number(amount) : null,
      p_order_ref: outcome === "order_confirmed" ? orderRef : null,
      p_do_not_contact: outcome === "not_interested" ? doNotContact : false,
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
    setAmount("");
    setOrderRef("");
    setDoNotContact(false);
    setSaveKey("");
    setMessage("Saved. You can fetch the next lead.");
    await refreshHome();
  }

  const fetchDisabled =
    pending || Boolean(lead) || home.profile.presence === "on_break";

  return (
    <main className="mx-auto grid w-full max-w-6xl gap-5 px-5 py-6 lg:grid-cols-[1.4fr_0.8fr]">
      <section className="space-y-5">
        <div className="rounded-[28px] border border-line bg-surface p-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-sm font-semibold uppercase tracking-[0.16em] text-brand">
                Current lead
              </p>
              <h2 className="mt-1 font-[family-name:var(--font-display)] text-3xl">
                {lead ? lead.customer_name || "Customer" : "No active lead"}
              </h2>
              <p className="mt-2 max-w-xl text-muted">
                {lead
                  ? "Call this customer, then save one outcome. Fetch stays locked until the save succeeds."
                  : home.profile.presence === "on_break"
                    ? "You are on break. Go available before fetching a lead."
                    : "Fetch one lead when you are ready to call."}
              </p>
            </div>
            <div className="flex gap-2">
              <button
                className="rounded-full border border-line px-4 py-2 text-sm font-semibold disabled:opacity-50"
                type="button"
                onClick={toggleBreak}
                disabled={pending || Boolean(lead)}
              >
                {home.profile.presence === "on_break" ? "Go available" : "On break"}
              </button>
              <button
                className="rounded-full bg-brand px-5 py-2 text-sm font-semibold text-white disabled:opacity-50"
                type="button"
                onClick={fetchLead}
                disabled={fetchDisabled}
              >
                {pending ? "Working..." : "Fetch lead"}
              </button>
            </div>
          </div>

          {lead ? (
            <div className="mt-6 grid gap-3 sm:grid-cols-2">
              <Info label="Phone" value={lead.phone ?? "—"} href={lead.phone ? `tel:${lead.phone}` : undefined} />
              <Info label="Lead ID" value={String(lead.lead_id)} />
              <Info label="Product" value={lead.product} />
              <Info label="Language" value={lead.language ?? "—"} />
              <Info label="Source" value={lead.source ?? "—"} />
              <Info label="Attempts" value={String(lead.attempt_count)} />
              <Info label="Promised callback" value={formatIst(lead.promised_callback_at)} />
              <Info label="Assigned" value={formatIst(lead.assigned_at)} />
              {lead.enquiry ? (
                <div className="sm:col-span-2 rounded-2xl bg-bg px-4 py-3">
                  <p className="text-xs font-semibold uppercase tracking-wide text-muted">Enquiry</p>
                  <p className="mt-1">{lead.enquiry}</p>
                </div>
              ) : null}
            </div>
          ) : (
            <div className="mt-6 rounded-2xl bg-bg px-4 py-4 text-muted">
              {home.next_callback_at
                ? `Next scheduled callback: ${formatIst(home.next_callback_at)}`
                : "No callback is waiting."}
            </div>
          )}
        </div>

        {lead ? (
          <form onSubmit={saveOutcome} className="rounded-[28px] border border-line bg-surface p-6">
            <h3 className="font-[family-name:var(--font-display)] text-2xl">Save call result</h3>
            <p className="mt-1 text-muted">A remark is required for every save.</p>

            <div className="mt-5 grid gap-3 md:grid-cols-2">
              {outcomes.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setOutcome(item.id)}
                  className={`rounded-2xl border px-4 py-3 text-left ${
                    outcome === item.id
                      ? "border-brand bg-[#e7f3f1]"
                      : "border-line bg-white"
                  }`}
                >
                  <p className="font-semibold">{item.title}</p>
                  <p className="text-sm text-muted">{item.hint}</p>
                </button>
              ))}
            </div>

            {outcome === "callback" ? (
              <label className="mt-4 block text-sm font-semibold">
                Callback time (IST)
                <input
                  className="mt-2 w-full rounded-2xl border border-line px-4 py-3"
                  type="datetime-local"
                  value={callbackAt}
                  onChange={(event) => setCallbackAt(event.target.value)}
                  required
                />
              </label>
            ) : null}

            {outcome === "order_confirmed" ? (
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                <Field label="Product" value={product} onChange={setProduct} />
                <Field label="Quantity" value={quantity} onChange={setQuantity} type="number" />
                <Field label="Order value (INR)" value={amount} onChange={setAmount} type="number" />
                <Field label="Order reference" value={orderRef} onChange={setOrderRef} />
              </div>
            ) : null}

            {outcome === "not_interested" ? (
              <label className="mt-4 flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={doNotContact}
                  onChange={(event) => setDoNotContact(event.target.checked)}
                />
                Customer asked for no further contact
              </label>
            ) : null}

            <label className="mt-4 block text-sm font-semibold">
              Remark
              <textarea
                className="mt-2 min-h-28 w-full rounded-2xl border border-line px-4 py-3"
                value={remark}
                onChange={(event) => setRemark(event.target.value)}
                required
              />
            </label>

            <button
              className="mt-5 rounded-2xl bg-ink px-5 py-3 font-semibold text-white disabled:opacity-50"
              type="submit"
              disabled={pending}
            >
              {pending ? "Saving..." : "Save outcome"}
            </button>
          </form>
        ) : null}

        {lead?.prior_remarks?.length ? (
          <div className="rounded-[28px] border border-line bg-surface p-6">
            <h3 className="font-semibold">Previous remarks</h3>
            <ul className="mt-3 space-y-3">
              {lead.prior_remarks.map((item) => (
                <li key={`${item.created_at}-${item.remark}`} className="rounded-2xl bg-bg px-4 py-3">
                  <p className="text-sm font-semibold">{outcomeLabel(item.outcome)}</p>
                  <p className="text-sm text-muted">{formatIst(item.created_at)}</p>
                  <p className="mt-1">{item.remark}</p>
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        {error ? <Banner tone="danger" text={error} /> : null}
        {message ? <Banner tone="ok" text={message} /> : null}
      </section>

      <aside className="space-y-5">
        <FollowupCard title="Overdue" items={home.followups.overdue} empty="No overdue callbacks." />
        <FollowupCard title="Today" items={home.followups.today} empty="No callbacks left today." />
        <FollowupCard title="Upcoming" items={home.followups.upcoming} empty="No upcoming callbacks." />
        <div className="rounded-[28px] border border-line bg-surface p-5">
          <h3 className="font-semibold">Your totals</h3>
          <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
            <Stat label="Handled" value={String(home.stats.handled_leads)} />
            <Stat label="Orders" value={String(home.stats.confirmed_orders)} />
            <Stat label="Sales" value={formatInr(home.stats.confirmed_sales)} />
            <Stat
              label="Conversion"
              value={home.stats.conversion == null ? "—" : `${home.stats.conversion}%`}
            />
          </dl>
        </div>
      </aside>
    </main>
  );
}

function FollowupCard({
  title,
  items,
  empty,
}: {
  title: string;
  items: Followup[];
  empty: string;
}) {
  return (
    <div className="rounded-[28px] border border-line bg-surface p-5">
      <h3 className="font-semibold">{title}</h3>
      <p className="mt-1 text-sm text-muted">Phone and name stay hidden until the lead is active.</p>
      {items.length === 0 ? (
        <p className="mt-3 text-sm text-muted">{empty}</p>
      ) : (
        <ul className="mt-3 space-y-2">
          {items.map((item) => (
            <li key={item.id} className="rounded-2xl bg-bg px-3 py-3 text-sm">
              <p className="font-semibold">Lead {item.lead_id}</p>
              <p className="text-muted">{formatIst(item.due_at)}</p>
              <p className="mt-1">{item.last_remark}</p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Info({
  label,
  value,
  href,
}: {
  label: string;
  value: string;
  href?: string;
}) {
  return (
    <div className="rounded-2xl bg-bg px-4 py-3">
      <p className="text-xs font-semibold uppercase tracking-wide text-muted">{label}</p>
      {href ? (
        <a className="mt-1 block text-lg font-semibold text-brand" href={href}>
          {value}
        </a>
      ) : (
        <p className="mt-1 text-lg font-semibold">{value}</p>
      )}
    </div>
  );
}

function Field({
  label,
  value,
  onChange,
  type = "text",
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  type?: string;
}) {
  return (
    <label className="block text-sm font-semibold">
      {label}
      <input
        className="mt-2 w-full rounded-2xl border border-line px-4 py-3"
        type={type}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        required
      />
    </label>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl bg-bg px-3 py-3">
      <dt className="text-muted">{label}</dt>
      <dd className="mt-1 text-lg font-semibold">{value}</dd>
    </div>
  );
}

function Banner({ tone, text }: { tone: "ok" | "danger"; text: string }) {
  return (
    <p
      className={`rounded-2xl px-4 py-3 text-sm ${
        tone === "ok" ? "bg-[#e5f4ec] text-ok" : "bg-[#f8e8e6] text-danger"
      }`}
    >
      {text}
    </p>
  );
}
