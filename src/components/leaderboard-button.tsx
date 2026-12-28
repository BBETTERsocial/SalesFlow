"use client";

import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { createClient } from "@/lib/supabase/client";
import type { LeaderboardRow } from "@/lib/types";

const ranges = [
  { id: "today", label: "Today" },
  { id: "week", label: "This Week" },
  { id: "month", label: "This Month" },
] as const;

export function LeaderboardButton({
  variant = "header",
  onOpenChange,
}: {
  variant?: "header" | "tab";
  onOpenChange?: (open: boolean) => void;
}) {
  const supabase = useMemo(() => createClient(), []);
  const [mounted, setMounted] = useState(false);
  const [open, setOpen] = useState(false);
  const [range, setRange] = useState<(typeof ranges)[number]["id"]>("today");
  const [rows, setRows] = useState<LeaderboardRow[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    onOpenChange?.(open);
  }, [open, onOpenChange]);

  useEffect(() => {
    if (!open) return;
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  async function load(nextRange: (typeof ranges)[number]["id"]) {
    setRange(nextRange);
    setError("");
    setLoading(true);
    const { data, error: loadError } = await supabase.rpc("get_leaderboard", {
      p_range: nextRange,
    });
    setLoading(false);
    if (loadError) {
      setError(loadError.message);
      setRows([]);
      return;
    }
    setRows((data as LeaderboardRow[]) ?? []);
  }

  const modal =
    open && mounted
      ? createPortal(
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
            onClick={() => setOpen(false)}
          >
            <div
              className="max-h-[85vh] w-full max-w-2xl overflow-y-auto rounded-[28px] bg-surface p-6 shadow-xl"
              onClick={(event) => event.stopPropagation()}
            >
              <div className="flex items-center justify-between gap-3">
                <h2 className="font-[family-name:var(--font-display)] text-2xl">Leaderboard</h2>
                <button className="text-sm font-semibold" type="button" onClick={() => setOpen(false)}>
                  Close
                </button>
              </div>
              <div className="mt-4 flex flex-wrap gap-2">
                {ranges.map((item) => (
                  <button
                    key={item.id}
                    className={`rounded-full px-3 py-1 text-sm font-semibold ${
                      range === item.id ? "bg-brand text-white" : "border border-line"
                    }`}
                    type="button"
                    onClick={() => void load(item.id)}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
              {error ? <p className="mt-3 text-sm text-danger">{error}</p> : null}
              {loading ? <p className="mt-4 text-sm text-muted">Loading leaderboard...</p> : null}
              <div className="mt-4 overflow-x-auto">
                <table className="min-w-full text-left text-sm">
                  <thead className="text-muted">
                    <tr>
                      <th className="px-2 py-2">Rank</th>
                      <th className="px-2 py-2">Agent Name</th>
                      <th className="px-2 py-2">Orders</th>
                      <th className="px-2 py-2">Conversion Rate (%)</th>
                      <th className="px-2 py-2">Handled Leads</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((row, index) => (
                      <tr
                        key={row.agent_id}
                        className={`border-t border-line ${row.is_self ? "bg-[#e7f3f1]" : ""}`}
                      >
                        <td className="px-2 py-2">{index + 1}</td>
                        <td className="px-2 py-2 font-semibold">{row.agent_name}</td>
                        <td className="px-2 py-2">{row.orders}</td>
                        <td className="px-2 py-2">{row.conversion == null ? "—" : `${row.conversion}%`}</td>
                        <td className="px-2 py-2">{row.handled_leads}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>,
          document.body,
        )
      : null;

  return (
    <>
      <button
        className={`rounded-full ${variant === "tab" ? "px-4" : "px-3"} py-2 text-sm font-semibold ${
          open ? "bg-brand text-white" : "border border-line"
        }`}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => {
          setOpen(true);
          void load(range);
        }}
      >
        Leaderboard
      </button>
      {modal}
    </>
  );
}
