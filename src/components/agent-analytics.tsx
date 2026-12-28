"use client";

import { useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";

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
  days: Day[];
  hours: { hour: number; calls: number; answered: number; orders: number }[];
  products: { date: string; product: string; calls: number; orders: number }[];
};

const ranges = [
  { id: 1, label: "Today" },
  { id: 7, label: "7 Days" },
  { id: 30, label: "30 Days" },
] as const;

const outcomeStyles = [
  { key: "ordered", label: "Ordered", color: "#0f6b61" },
  { key: "not_answered", label: "Not Answered", color: "#c46b4e" },
  { key: "callback", label: "Call Back", color: "#d9a441" },
  { key: "not_interested", label: "Not Interested", color: "#7b8794" },
  { key: "other", label: "Other", color: "#7c6aa6" },
] as const;

const series = [
  { key: "calls", label: "Calls", color: "#0f6b61" },
  { key: "answered", label: "Answered", color: "#6aaea0" },
  { key: "orders", label: "Orders", color: "#d9a441" },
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

export function AgentAnalytics({
  data,
  onData,
}: {
  data: AgentAnalyticsData | null;
  onData: (data: AgentAnalyticsData) => void;
}) {
  const [range, setRange] = useState<1 | 7 | 30>(7);
  const [selected, setSelected] = useState<number | null>(null);
  const [retrying, setRetrying] = useState(false);
  const [retryError, setRetryError] = useState("");

  const view = useMemo(() => {
    if (!data) return null;
    const days = data.days.slice(-range);
    const total = { calls: 0, answered: 0, orders: 0, ordered: 0, not_answered: 0, callback: 0, not_interested: 0, other: 0 };
    for (const day of days) {
      for (const key of Object.keys(total) as (keyof typeof total)[]) total[key] += Number(day[key]);
    }

    let points: { label: string; fullLabel: string; calls: number; answered: number; orders: number }[];
    if (range === 1) {
      // Show the usual working day, expanding to include any earlier or later activity.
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
    return { total, points, products };
  }, [data, range]);

  async function retry() {
    setRetrying(true);
    setRetryError("");
    try {
      const { data: next, error } = await createClient().rpc("get_agent_analytics");
      if (error || !next) {
        setRetryError("Could not load analytics. Please try again.");
      } else {
        onData(next as AgentAnalyticsData);
      }
    } catch {
      setRetryError("Could not load analytics. Please try again.");
    } finally {
      setRetrying(false);
    }
  }

  if (!view) {
    return (
      <section className="rounded-[28px] border border-line bg-surface p-6">
        <h2 className="font-[family-name:var(--font-display)] text-2xl">Analytics</h2>
        <p className="mt-2 text-sm text-muted" role="status">{retryError || "Could not load analytics."}</p>
        <button type="button" disabled={retrying} onClick={() => void retry()} className="mt-4 rounded-full border border-line px-4 py-2 text-sm font-semibold disabled:opacity-50">
          {retrying ? "Loading..." : "Try again"}
        </button>
      </section>
    );
  }

  const { total, points, products } = view;
  const max = Math.max(1, ...points.map((point) => Math.max(point.calls, point.answered, point.orders)));
  const step = Math.max(1, Math.ceil(max / 4));
  const tickCount = max < 4 ? max : 4;
  const top = step * tickCount;
  const ticks = Array.from({ length: tickCount + 1 }, (_, index) => index);
  const active = selected !== null ? points[selected] : null;
  const labelEvery = Math.ceil(points.length / (range === 30 ? 6 : 8));

  const segments = outcomeStyles.map((item, index) => {
    const value = total[item.key];
    const percent = total.calls > 0 ? (value / total.calls) * 100 : 0;
    const previous = outcomeStyles.slice(0, index).reduce((sum, earlier) => sum + total[earlier.key], 0);
    const offset = total.calls > 0 ? (previous / total.calls) * 100 : 0;
    return { ...item, value, percent, offset };
  });
  const maxProduct = Math.max(1, ...products.map((product) => product.calls));

  return (
    <section className="space-y-3" aria-label="Analytics">
      <div className="flex flex-wrap items-center justify-between gap-3 px-1 pt-3">
        <div>
          <h2 className="font-[family-name:var(--font-display)] text-2xl">Analytics</h2>
          <p className="text-sm text-muted">Your calling activity and results · IST</p>
        </div>
        <div className="flex gap-1 rounded-full border border-line bg-surface p-1" role="group" aria-label="Analytics date range">
          {ranges.map((item) => (
            <button
              key={item.id}
              type="button"
              aria-pressed={range === item.id}
              onClick={() => {
                setRange(item.id);
                setSelected(null);
              }}
              className={`rounded-full px-4 py-2 text-sm font-semibold ${range === item.id ? "bg-brand text-white" : "text-muted hover:bg-bg"}`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid gap-3 lg:grid-cols-5">
        <div className="min-w-0 rounded-[28px] border border-line bg-surface p-5 lg:col-span-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-semibold">{range === 1 ? "Hourly activity" : "Daily activity"}</h3>
            <div className="flex flex-wrap gap-3 text-xs text-muted">
              {series.map((item) => (
                <span key={item.key} className="flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: item.color }} />
                  {item.label}
                </span>
              ))}
            </div>
          </div>

          <div className="mt-5 flex h-60 gap-2">
            <div className="relative w-6 shrink-0 text-right text-xs text-muted" aria-hidden="true">
              {ticks.map((tick) => (
                <span key={tick} className="absolute right-0 translate-y-1/2" style={{ bottom: `${(tick / tickCount) * 100}%` }}>
                  {tick * step}
                </span>
              ))}
            </div>
            <div className="relative min-w-0 flex-1">
              {ticks.map((tick) => (
                <div key={tick} className="absolute inset-x-0 border-t border-line" style={{ bottom: `${(tick / tickCount) * 100}%` }} />
              ))}
              {range === 30 ? (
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
                  const description = `${point.fullLabel}: ${summary(point, ", ")}`;
                  return (
                    <button
                      key={`${point.label}-${index}`}
                      type="button"
                      title={description}
                      aria-label={description}
                      aria-pressed={selected === index}
                      onClick={() => setSelected(index)}
                      onMouseEnter={() => setSelected(index)}
                      onFocus={() => setSelected(index)}
                      className={`flex h-full min-w-0 flex-1 items-end justify-center gap-px rounded-t-md px-px hover:bg-black/[0.03] focus-visible:outline-2 focus-visible:outline-brand ${selected === index ? "bg-black/[0.03]" : ""}`}
                    >
                      {range !== 30 && series.map((item) => (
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
          <div className="ml-8 mt-2 flex" aria-hidden="true">
            {points.map((point, index) => (
              <div key={`${point.label}-${index}`} className="relative h-5 min-w-0 flex-1">
                {index % labelEvery === 0 ? (
                  <span className="absolute left-1/2 -translate-x-1/2 whitespace-nowrap text-[10px] text-muted sm:text-xs">
                    {range === 1 ? point.label.slice(0, 2) : point.label}
                  </span>
                ) : null}
              </div>
            ))}
          </div>
          <p className="mt-3 min-h-5 text-sm text-muted" aria-live="polite">
            {active
              ? `${active.fullLabel}: ${summary(active)}`
              : summary(total)}
          </p>
        </div>

        <div className="min-w-0 rounded-[28px] border border-line bg-surface p-5 lg:col-span-2">
          <h3 className="font-semibold">Call outcomes</h3>
          <div className="relative mx-auto my-5 h-40 w-40">
            <svg viewBox="0 0 42 42" className="h-full w-full -rotate-90" role="img" aria-label={`Call outcomes for ${total.calls} calls`}>
              <circle cx="21" cy="21" r="15.9155" fill="none" stroke="#eee8dc" strokeWidth="5" />
              {segments.filter((segment) => segment.value > 0).map((segment) => (
                <circle
                  key={segment.key}
                  cx="21"
                  cy="21"
                  r="15.9155"
                  fill="none"
                  stroke={segment.color}
                  strokeWidth="5"
                  strokeDasharray={`${segment.percent} ${100 - segment.percent}`}
                  strokeDashoffset={-segment.offset}
                >
                  <title>{`${segment.label}: ${segment.value}`}</title>
                </circle>
              ))}
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              <span className="font-[family-name:var(--font-display)] text-3xl">{total.calls}</span>
              <span className="text-xs text-muted">Total calls</span>
            </div>
          </div>
          <ul className="space-y-2 text-sm">
            {segments.map((segment) => (
              <li key={segment.key} className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-2">
                  <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: segment.color }} />
                  {segment.label}
                </span>
                <span className="text-muted">{segment.value} · {Math.round(segment.percent)}%</span>
              </li>
            ))}
          </ul>
        </div>
      </div>

      <div className="rounded-[28px] border border-line bg-surface p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-semibold">Product performance</h3>
          {products.length > 6 ? <span className="text-xs text-muted">Top 6 of {products.length} products</span> : null}
        </div>
        {products.length === 0 ? (
          <p className="py-8 text-center text-sm text-muted">Product results will appear after you save a call.</p>
        ) : (
          <ul className="mt-4 grid gap-x-8 gap-y-4 md:grid-cols-2">
            {products.slice(0, 6).map((product) => (
              <li key={product.product}>
                <div className="mb-1.5 flex flex-wrap justify-between gap-2 text-sm">
                  <span className="font-semibold">{product.product}</span>
                  <span className="text-muted">{product.calls} {product.calls === 1 ? "call" : "calls"} · {product.orders} {product.orders === 1 ? "order" : "orders"}</span>
                </div>
                <div className="h-2.5 overflow-hidden rounded-full bg-bg">
                  <div className="h-full rounded-full bg-brand" style={{ width: `${(product.calls / maxProduct) * 100}%` }} />
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
