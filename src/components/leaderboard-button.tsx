"use client";

import { useEffect, useMemo, useState } from "react";
import { Trophy } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { EmptyState, Modal, Segmented, cx } from "@/components/ui/primitives";
import type { LeaderboardRow } from "@/lib/types";

const ranges = [
  { id: "today", label: "Today" },
  { id: "yesterday", label: "Yesterday" },
  { id: "week", label: "This Week" },
  { id: "month", label: "This Month" },
] as const;

export function LeaderboardButton({
  variant = "header",
  collapsed = false,
  onOpenChange,
}: {
  variant?: "header" | "tab";
  collapsed?: boolean;
  onOpenChange?: (open: boolean) => void;
}) {
  const supabase = useMemo(() => createClient(), []);
  const [open, setOpen] = useState(false);
  const [range, setRange] = useState<(typeof ranges)[number]["id"]>("today");
  const [rows, setRows] = useState<LeaderboardRow[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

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

  return (
    <>
      <button
        className={variant === "tab" ? cx("sidebar-link", open && "active") : "btn btn-secondary"}
        type="button"
        title={collapsed ? "Leaderboard" : undefined}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => {
          setOpen(true);
          void load(range);
        }}
      >
        <Trophy strokeWidth={1.75} aria-hidden="true" className="h-4 w-4" />
        <span className="sidebar-text">Leaderboard</span>
      </button>
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Leaderboard"
        description="Agent rankings by orders, conversion rate, and handled leads."
        size="lg"
      >
        <div className="mb-4">
          <Segmented
            label="Leaderboard period"
            value={range}
            options={ranges.map((item) => ({ value: item.id, label: item.label }))}
            onChange={(value) => void load(value)}
          />
        </div>
        {error ? <p role="alert" className="mb-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-danger">{error}</p> : null}
        {loading ? (
          <div role="status" aria-label="Loading leaderboard" className="space-y-2">
            {[0, 1, 2, 3].map((item) => <div key={item} className="skeleton h-10" />)}
          </div>
        ) : !error && rows.length === 0 ? (
          <EmptyState title="No leaderboard results" description="Results will appear here for the selected period." icon={Trophy} />
        ) : !error ? (
          <div className="overflow-x-auto rounded-lg border border-line">
            <table className="data-table">
              <thead>
                <tr>
                  <th scope="col">Rank</th>
                  <th scope="col">Agent Name</th>
                  <th scope="col" className="align-right">Orders</th>
                  <th scope="col" className="align-right">Conversion Rate</th>
                  <th scope="col" className="align-right">Handled Leads</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row, index) => (
                  <tr key={row.agent_id} className={row.is_self ? "[&>td]:!bg-brand-soft" : ""}>
                    <td>{index + 1}</td>
                    <td className="!font-medium !text-ink">
                      {row.agent_name}
                      {row.is_self ? <span className="ml-2 text-xs font-normal text-brand">You</span> : null}
                    </td>
                    <td className="align-right">{row.orders}</td>
                    <td className="align-right">{row.conversion == null ? "—" : `${row.conversion}%`}</td>
                    <td className="align-right">{row.handled_leads}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
      </Modal>
    </>
  );
}

