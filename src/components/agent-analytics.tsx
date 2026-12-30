"use client";

import { FormEvent, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { istToday } from "@/lib/format";
import { Button, Input } from "@/components/ui/primitives";

type Day = {
  date: string;
  calls: number;
  answered: number;
  orders: number;
  ordered: number;
  not_answered: number;
  callback: number;
  not_interested: number;
  other: number;
};

export type AgentAnalyticsData = {
  from?: string;
  to?: string;
  days: Day[];
  hours: { hour: number; calls: number; answered: number; orders: number }[];
  products: { date: string; product: string; calls: number; orders: number }[];
};

type RangeId = "today" | "7" | "30" | "custom";

const ranges: { id: RangeId; label: string }[] = [
  { id: "today", label: "Today" },
  { id: "7", label: "7 Days" },
  { id: "30", label: "30 Days" },
  { id: "custom", label: "Custom" },
];

const outcomeStyles = [
  { key: "ordered", label: "Ordered", color: "#15803D" },
  { key: "not_answered", label: "Not Answered", color: "#D97706" },
  { key: "callback", label: "Call Back", color: "#4F46E5" },
  { key: "not_interested", label: "Not Interested", color: "#94A3B8" },
  { key: "other", label: "Other", color: "#2563EB" },
] as const;

const series = [
  { key: "calls", label: "Calls", color: "#4F46E5" },
  { key: "answered", label: "Answered", color: "#A5B4FC" },
  { key: "orders", label: "Orders", color: "#15803D" },
] as const;

function summary(value: { calls: number; answered: number; orders: number }, separator = " · ") {
  return `${value.calls} ${value.calls === 1 ? "call" : "calls"}${separator}${value.answered} answered${separator}${value.orders} ${value.orders === 1 ? "order" : "orders"}`;
}

function dayLabel(date: string) {
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "UTC",
    day: "2-digit",
    month: "short",
  }).format(new Date(`${date}T00:00:00Z`));
}

function shiftIstDate(days: number) {
  const today = istToday();
  const date = new Date(`${today}T00:00:00+05:30`);
  date.setDate(date.getDate() + days);
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(date);
}

export function AgentAnalytics({
  data,
  onData,
  rpcName = "get_agent_analytics",
  description = "Your calling activity and results",
  showProducts = true,
}: {
  data: AgentAnalyticsData | null;
  onData: (data: AgentAnalyticsData) => void;
  rpcName?: "get_agent_analytics" | "get_admin_analytics";
  description?: string;
  showProducts?: boolean;
}) {
  const [range, setRange] = useState<RangeId>("7");
  const [customFrom, setCustomFrom] = useState(shiftIstDate(-6));
  const [customTo, setCustomTo] = useState(istToday());
  const [selected, setSelected] = useState<number | null>(null);
  const [retrying, setRetrying] = useState(false);
  const [retryError, setRetryError] = useState("");

  const span = data?.days.length ?? 0;
  const hourly = range === "today" || (range === "custom" && span === 1);

  const view = useMemo(() => {
    if (!data) return null;
    const days = range === "7" ? data.days.slice(-7) : range === "today" ? data.days.slice(-1) : data.days;
    const total = { calls: 0, answered: 0, orders: 0, ordered: 0, not_answered: 0, callback: 0, not_interested: 0, other: 0 };
    for (const day of days) {
      for (const key of Object.keys(total) as (keyof typeof total)[]) total[key] += Number(day[key]);
    }

    let points: { label: string; fullLabel: string; calls: number; answered: number; orders: number }[];
    if (hourly) {
      let start = 9;
      let end = 18;
      for (const hour of data.hours) {
        if (hour.calls > 0 || hour.orders > 0) {
          start = Math.min(start, hour.hour);
          end = Math.max(end, hour.hour);
        }
      }
      points = data.hours.filter((hour) => hour.hour >= start && hour.hour <= end).map((hour) => ({
        ...hour,
        label: `${String(hour.hour).padStart(2, "0")}:00`,
        fullLabel: `${String(hour.hour).padStart(2, "0")}:00 – ${String(hour.hour).padStart(2, "0")}:59`,
      }));
    } else {
      points = days.map((day) => ({
        ...day,
        label: dayLabel(day.date),
        fullLabel: dayLabel(day.date),
      }));
    }

    const firstDate = days[0]?.date ?? "";
    const productMap = new Map<string, { product: string; calls: number; orders: number }>();
    for (const row of data.products) {
      if (row.date < firstDate) continue;
      const current = productMap.get(row.product) ?? { product: row.product, calls: 0, orders: 0 };
      current.calls += Number(row.calls);
      current.orders += Number(row.orders);
      productMap.set(row.product, current);
    }
    const products = [...productMap.values()].sort(
      (a, b) => b.calls - a.calls || b.orders - a.orders || a.product.localeCompare(b.product),
    );
    return { total, points, products, dayCount: days.length };
  }, [data, hourly, range]);

  async function load(nextRange: RangeId, from?: string, to?: string) {
    setRetrying(true);
    setRetryError("");
    setSelected(null);
    try {
      const args =
        nextRange === "custom" && from && to
          ? { p_from: from, p_to: to }
          : nextRange === "today"
            ? { p_from: istToday(), p_to: istToday() }
            : nextRange === "7"
              ? { p_from: shiftIstDate(-6), p_to: istToday() }
              : nextRange === "30"
                ? { p_from: shiftIstDate(-29), p_to: istToday() }
                : {};
      const { data: next, error } = await createClient().rpc(rpcName, args);
      if (error || !next) {
        setRetryError(error?.message || "Could not load analytics. Please try again.");
      } else {
        onData(next as AgentAnalyticsData);
        setRange(nextRange);
      }
    } catch {
      setRetryError("Could not load analytics. Please try again.");
    } finally {
      setRetrying(false);
    }
  }

  function applyCustom(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!customFrom || !customTo) {
      setRetryError("Choose a start date and an end date.");
      return;
    }
    void load("custom", customFrom, customTo);
  }

  if (!view) {
    return (
      <section className="card card-body">
        <h2 className="section-title">Analytics</h2>
        <p className="mt-2 text-sm text-muted" role="status">{retryError || "Could not load analytics."}</p>
        <button type="button" disabled={retrying} onClick={() => void load(range, customFrom, customTo)} className="btn btn-secondary mt-4">
          {retrying ? "Loading..." : "Try again"}
        </button>
      </section>
    );
  }

  const { total, points, products, dayCount } = view;
  const max = Math.max(1, ...points.map((point) => Math.max(point.calls, point.answered, point.orders)));
  const step = Math.max(1, Math.ceil(max / 4));
  const tickCount = max < 4 ? max : 4;
  const top = step * tickCount;
  const ticks = Array.from({ length: tickCount + 1 }, (_, index) => index);
  const active = selected !== null ? points[selected] : null;
  const labelEvery = Math.ceil(points.length / (dayCount >= 30 ? 6 : 8));
  const lineChart = !hourly && dayCount >= 30;

  const segments = outcomeStyles.map((item) => {
    const value = total[item.key];
    const percent = total.calls > 0 ? (value / total.calls) * 100 : 0;
    return { ...item, value, percent };
  });
  return (
    <section className="space-y-4" aria-label="Analytics">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-baseline gap-x-3">
          <h2 className="section-title">Analytics</h2>
          <p className="text-[13px] text-muted">{description}</p>
        </div>
        <div className="segmented" role="group" aria-label="Analytics date range">
          {ranges.map((item) => (
            <button
              key={item.id}
              type="button"
              aria-pressed={range === item.id}
              disabled={retrying}
              onClick={() => {
                if (item.id === "custom") {
                  setRange("custom");
                  return;
                }
                void load(item.id);
              }}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {range === "custom" ? (
        <form className="flex flex-wrap items-end gap-2" onSubmit={applyCustom}>
          <label className="text-xs text-muted">
            From
            <Input aria-label="Analytics start date" className="mt-1 !w-auto" type="date" value={customFrom} onChange={(event) => setCustomFrom(event.target.value)} />
          </label>
          <label className="text-xs text-muted">
            To
            <Input aria-label="Analytics end date" className="mt-1 !w-auto" type="date" value={customTo} onChange={(event) => setCustomTo(event.target.value)} />
          </label>
          <Button type="submit" disabled={retrying}>{retrying ? "Loading..." : "Apply dates"}</Button>
          {retryError ? <p className="text-sm text-danger" role="alert">{retryError}</p> : null}
        </form>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-5">
        <div className="flex min-w-0 flex-col card lg:col-span-3">
          <div className="card-header">
            <h3 className="section-title">{hourly ? "Hourly activity" : "Daily activity"}</h3>
            <div className="flex flex-wrap gap-3 text-xs text-muted">
              {series.map((item) => (
                <span key={item.key} className="flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-sm" style={{ backgroundColor: item.color }} />
                  {item.label}
                </span>
              ))}
            </div>
          </div>

          <div className="mx-4 mt-6 flex h-52 gap-2">
            <div className="relative w-6 shrink-0 text-right text-xs text-muted tabular-nums" aria-hidden="true">
              {ticks.map((tick) => (
                <span key={tick} className="absolute right-0 translate-y-1/2 leading-none" style={{ bottom: `${(tick / tickCount) * 100}%` }}>
                  {tick * step}
                </span>
              ))}
            </div>
            <div className="relative min-w-0 flex-1">
              {ticks.map((tick) => (
                <div key={tick} className="absolute inset-x-0 border-t border-line" style={{ bottom: `${(tick / tickCount) * 100}%` }} />
              ))}
              {lineChart ? (
                <svg className="pointer-events-none absolute inset-0 h-full w-full overflow-visible" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
                  {series.map((item, seriesIndex) => (
                    <polyline
                      key={item.key}
                      fill="none"
                      stroke={item.color}
                      strokeWidth={seriesIndex === 0 ? 3 : 2}
                      strokeDasharray={seriesIndex === 0 ? undefined : seriesIndex === 1 ? "6 4" : "2 3"}
                      strokeLinejoin="round"
                      vectorEffect="non-scaling-stroke"
                      points={points.map((point, index) => `${((index + 0.5) / points.length) * 100},${100 - (point[item.key] / top) * 100}`).join(" ")}
                    />
                  ))}
                </svg>
              ) : null}
              <div className="absolute inset-0 flex items-end">
                {points.map((point, index) => {
                  const descriptionText = `${point.fullLabel}: ${summary(point, ", ")}`;
                  return (
                    <button
                      key={`${point.label}-${index}`}
                      type="button"
                      title={descriptionText}
                      aria-label={descriptionText}
                      aria-pressed={selected === index}
                      onClick={() => setSelected(index)}
                      onMouseEnter={() => setSelected(index)}
                      onFocus={() => setSelected(index)}
                      className={`flex h-full min-w-0 flex-1 items-end justify-center gap-px rounded-t-md px-px hover:bg-black/[0.03] focus-visible:outline-2 focus-visible:outline-brand ${selected === index ? "bg-black/[0.03]" : ""}`}
                    >
                      {!lineChart && series.map((item) => (
                        <span
                          key={item.key}
                          className="block w-1/4 max-w-5 rounded-t-sm"
                          style={{ height: `${(point[item.key] / top) * 100}%`, backgroundColor: item.color }}
                        />
                      ))}
                    </button>
                  );
                })}
              </div>
              {total.calls === 0 && total.orders === 0 ? (
                <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                  <p className="rounded-full bg-surface px-4 py-2 text-center text-sm text-muted">No calls saved in this period.</p>
                </div>
              ) : null}
            </div>
          </div>
          <div className="mb-4 ml-12 mr-4 mt-2 flex" aria-hidden="true">
            {points.map((point, index) => (
              <div key={`${point.label}-${index}`} className="relative h-5 min-w-0 flex-1">
                {index % labelEvery === 0 ? (
                  <span className="absolute left-1/2 -translate-x-1/2 whitespace-nowrap text-[10px] text-muted sm:text-xs">
                    {hourly ? point.label.slice(0, 2) : point.label}
                  </span>
                ) : null}
              </div>
            ))}
          </div>
          <p className="mt-auto border-t border-line px-4 py-3 text-xs text-muted tabular-nums" aria-live="polite">
            {active
              ? `${active.fullLabel}: ${summary(active)}`
              : `Total: ${summary(total)}`}
          </p>
        </div>

        <div className="flex min-w-0 flex-col card lg:col-span-2">
          <div className="card-header">
            <h3 className="section-title">Call outcomes</h3>
            <span className="text-xs text-muted tabular-nums">{total.calls} {total.calls === 1 ? "call" : "calls"}</span>
          </div>
          <div className="card-body flex flex-1 flex-col">
            <ul className="flex flex-1 flex-col divide-y divide-line text-[13px]">
              {segments.map((segment) => (
                <li key={segment.key} className="flex flex-1 flex-col justify-center py-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-2">
                      <span className="h-2 w-2 shrink-0 rounded-sm" style={{ backgroundColor: segment.color }} />
                      {segment.label}
                    </span>
                    <span className="flex items-center gap-3 tabular-nums">
                      <span className={segment.value ? "font-medium text-ink" : "text-muted"}>{segment.value}</span>
                      <span className="w-10 text-right text-xs text-muted">{Math.round(segment.percent)}%</span>
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>

      {showProducts ? (
      <div className="card">
        <div className="card-header">
          <h3 className="section-title">Product performance</h3>
          {products.length > 6 ? <span className="text-xs text-muted">Top 6 of {products.length} products</span> : null}
        </div>
        <div className="card-body">
        {products.length === 0 ? (
          <p className="py-8 text-center text-sm text-muted">Product results will appear after calls are saved.</p>
        ) : (
          <ul className="grid gap-x-8 gap-y-4 md:grid-cols-2">
            {products.slice(0, 6).map((product) => (
              <li key={product.product}>
                <div className="flex flex-wrap justify-between gap-2 text-sm">
                  <span className="font-medium">{product.product}</span>
                  <span className="text-muted">{product.calls} {product.calls === 1 ? "call" : "calls"} · {product.orders} {product.orders === 1 ? "order" : "orders"}</span>
                </div>
              </li>
            ))}
          </ul>
        )}
        </div>
      </div>
      ) : null}
    </section>
  );
}
