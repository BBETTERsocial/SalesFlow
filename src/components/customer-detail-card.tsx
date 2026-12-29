"use client";

import type { FormEvent } from "react";
import {
  CalendarClock,
  Check,
  CircleEllipsis,
  Phone,
  PhoneMissed,
  RotateCcw,
  ShoppingBag,
  ThumbsDown,
  type LucideIcon,
} from "lucide-react";
import { Button, CardHeader, Input, StatusBadge, Textarea, cx, initials } from "@/components/ui/primitives";
import { CopyPhoneButton } from "@/components/ui/copy-phone-button";
import { formatIst, outcomeLabel, statusLabel } from "@/lib/format";
import type { ActiveLead, Remark } from "@/lib/types";

export type OutcomeId = "order_confirmed" | "no_answer" | "callback" | "not_interested" | "other";

const outcomes: { id: OutcomeId; title: string; icon: LucideIcon }[] = [
  { id: "order_confirmed", title: "Ordered", icon: ShoppingBag },
  { id: "no_answer", title: "Not Answered", icon: PhoneMissed },
  { id: "callback", title: "Call Back", icon: CalendarClock },
  { id: "not_interested", title: "Not Interested", icon: ThumbsDown },
  { id: "other", title: "Other", icon: CircleEllipsis },
];

export function ActivityTimeline({
  items,
  empty = "No previous activity.",
}: {
  items: { id: string | number; title: string; description?: string | null; time?: string | null }[];
  empty?: string;
}) {
  if (items.length === 0) return <p className="text-[13px] text-muted">{empty}</p>;
  return (
    <ol className="space-y-0">
      {items.map((item, index) => (
        <li key={item.id} className="relative flex gap-3 pb-4 last:pb-0">
          {index < items.length - 1 ? <span className="absolute bottom-0 left-[3px] top-3 w-px bg-line" aria-hidden="true" /> : null}
          <span className="relative mt-1.5 h-[7px] w-[7px] shrink-0 rounded-full bg-brand" aria-hidden="true" />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
              <p className="text-[13px] font-medium text-ink">{item.title}</p>
              {item.time ? <time className="text-xs text-muted tabular-nums">{formatIst(item.time)}</time> : null}
            </div>
            {item.description ? <p className="mt-0.5 whitespace-pre-wrap break-words text-[13px] text-muted">{item.description}</p> : null}
          </div>
        </li>
      ))}
    </ol>
  );
}

function remarkItems(remarks: Remark[]) {
  return remarks.map((item, index) => ({
    id: index,
    title: outcomeLabel(item.outcome),
    description: item.remark || null,
    time: item.created_at,
  }));
}

export function CustomerDetailCard({ lead }: { lead: ActiveLead }) {
  const name = lead.customer_name || "Customer";
  const leadType = lead.lead_type === "CALL_BACK" ? "Call Back" : lead.lead_type === "RETRY" ? "Retry" : "New";
  const details: [string, string][] = [
    ["Product", lead.product || "—"],
    ["Lead source", lead.source || "—"],
    ["Language", lead.language || "—"],
    ["Assigned at", formatIst(lead.assigned_at)],
    ["Unanswered attempts", `${lead.attempt_count ?? 0} / 3`],
  ];

  return (
    <section className="card">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-line p-4">
        <div className="flex min-w-0 items-center gap-3">
          <span className="avatar !h-10 !w-10 !bg-brand-soft !text-sm !text-brand-dark">{initials(name)}</span>
          <div className="min-w-0">
            <h2 className="mb-1 break-words text-xl font-semibold leading-6 tracking-tight">{name}</h2>
            <div className="mt-1 flex flex-wrap items-center gap-2">
              <StatusBadge label={leadType} />
              {lead.status && statusLabel(lead.status) !== leadType ? <StatusBadge label={statusLabel(lead.status)} /> : null}
            </div>
          </div>
        </div>
        {lead.phone ? (
          <div className="flex flex-wrap items-center gap-2">
            <a href={`tel:${lead.phone}`} className="btn btn-secondary tabular-nums">
              <Phone className="h-4 w-4 text-brand" strokeWidth={1.75} aria-hidden="true" />
              {lead.phone}
            </a>
            <CopyPhoneButton key={`${lead.lead_id}-${lead.phone}`} phone={lead.phone} />
          </div>
        ) : (
          <span className="text-sm text-muted">No phone number</span>
        )}
      </div>

      {lead.lead_type === "CALL_BACK" ? (
        <div className="flex items-start gap-2 border-b border-amber-200 bg-amber-50 px-5 py-3 text-[13px] text-warn">
          <CalendarClock className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
          <p><span className="font-medium">Scheduled call back:</span> {formatIst(lead.promised_callback_at)} · {lead.last_remark || "No last remark"}</p>
        </div>
      ) : null}
      {lead.lead_type === "RETRY" ? (
        <div className="flex items-start gap-2 border-b border-blue-200 bg-blue-50 px-5 py-3 text-[13px] text-info">
          <RotateCcw className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
          <p><span className="font-medium">Retry (Attempt {Math.min(lead.attempt_count + 1, 3)}/3)</span> · Last attempt {formatIst(lead.last_attempt_at)}</p>
        </div>
      ) : null}

      <div className="card-body">
        <dl className="grid grid-cols-2 gap-x-6 gap-y-4">
          {details.map(([label, value]) => (
            <div key={label} className="min-w-0">
              <dt className="text-xs text-muted">{label}</dt>
              <dd className="mt-1 break-words text-sm font-medium">{value}</dd>
            </div>
          ))}
        </dl>
        <div className="mt-4 border-t border-line pt-4">
          <h3 className="text-xs text-muted">Customer enquiry</h3>
          <p className="mt-1 whitespace-pre-wrap break-words text-sm">{lead.enquiry || "No enquiry recorded."}</p>
        </div>
      </div>
    </section>
  );
}

export function CustomerActivity({ lead }: { lead: ActiveLead }) {
  const remarks = lead.prior_remarks ?? [];
  return (
    <section className="card">
      <CardHeader title="Previous interactions" description="Earlier calls and customer remarks · IST" />
      <div className="card-body">
        {remarks.length > 0 ? (
          <ActivityTimeline items={remarkItems(remarks)} />
        ) : lead.last_remark ? (
          <ActivityTimeline items={[{ id: "last", title: "Last remark", description: lead.last_remark, time: lead.last_attempt_at }]} />
        ) : (
          <p className="text-[13px] text-muted">No previous interactions with this customer.</p>
        )}
      </div>
    </section>
  );
}

export function DispositionForm({
  outcome,
  remark,
  callbackAt,
  orderRef,
  pending,
  error,
  onOutcome,
  onRemark,
  onCallbackAt,
  onOrderRef,
  onSubmit,
}: {
  outcome: OutcomeId | "";
  remark: string;
  callbackAt: string;
  orderRef: string;
  pending: boolean;
  error: string;
  onOutcome: (value: OutcomeId) => void;
  onRemark: (value: string) => void;
  onCallbackAt: (value: string) => void;
  onOrderRef: (value: string) => void;
  onSubmit: (event: FormEvent) => void;
}) {
  return (
    <form onSubmit={onSubmit} className="card">
      <CardHeader title="Save call result" />
      <div className="card-body space-y-4">
        <fieldset disabled={pending}>
          <legend className="mb-2 text-[13px] font-medium text-gray-700">Call outcome</legend>
          <div className="grid grid-cols-2 gap-2">
            {outcomes.map((item) => {
              const Icon = item.icon;
              const selected = outcome === item.id;
              return (
                <label
                  key={item.id}
                  className={cx(
                    "relative flex min-h-10 cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-[13px] font-medium transition-colors duration-150 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-brand",
                    selected ? "border-brand bg-brand-soft text-brand-dark" : "border-line bg-surface text-gray-700 hover:bg-subtle",
                    pending && "cursor-not-allowed opacity-60",
                  )}
                >
                  <input
                    type="radio"
                    name="outcome"
                    value={item.id}
                    checked={selected}
                    onChange={() => onOutcome(item.id)}
                    className="sr-only"
                  />
                  <span className={cx("flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full border", selected ? "border-brand bg-brand" : "border-gray-400 bg-surface")} aria-hidden="true">
                    {selected ? <span className="h-1.5 w-1.5 rounded-full bg-white" /> : null}
                  </span>
                  <span className="flex-1">{item.title}</span>
                  <Icon className="h-4 w-4 shrink-0 opacity-70" strokeWidth={1.75} aria-hidden="true" />
                </label>
              );
            })}
          </div>
        </fieldset>

        {outcome === "callback" ? (
          <label className="field-label">
            Date & Time (IST)
            <Input type="datetime-local" value={callbackAt} onChange={(event) => onCallbackAt(event.target.value)} required />
          </label>
        ) : null}

        {outcome === "order_confirmed" ? (
          <label className="field-label">
            Order ID
            <Input
              value={orderRef}
              onChange={(event) => onOrderRef(event.target.value)}
              required
              autoComplete="off"
              placeholder="Enter the order ID"
            />
          </label>
        ) : null}

        <label className="field-label">
          <span>Remark <span className="font-normal text-muted">{outcome === "other" ? "(required)" : "(optional)"}</span></span>
          <Textarea
            value={remark}
            onChange={(event) => onRemark(event.target.value)}
            required={outcome === "other"}
            placeholder="Add notes about this conversation"
            rows={3}
          />
        </label>

        {error ? <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-[13px] text-danger">{error}</p> : null}

        <Button type="submit" variant="primary" className="w-full !min-h-10" disabled={pending}>
          <Check className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
          {pending ? "Saving..." : "Save call result"}
        </Button>
      </div>
    </form>
  );
}
