import { redirect } from "next/navigation";
import { AgentDesk } from "@/components/agent-desk";
import { AppHeader } from "@/components/app-header";
import { Heartbeat } from "@/components/heartbeat";
import { requireProfile } from "@/lib/auth";
import type { AgentCallbackRow, AgentHistoryRow, AgentHome, DayMetrics } from "@/lib/types";

const tabs = [
  { id: "db", label: "Dashboard" },
  { id: "active", label: "Active" },
  { id: "history", label: "History" },
  { id: "callbacks", label: "Call Backs" },
];

export default async function AgentPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const { supabase, profile } = await requireProfile();
  if (profile.role !== "agent") redirect("/admin");

  const params = await searchParams;
  const tab = tabs.some((item) => item.id === params.tab) ? params.tab! : "db";

  const [homeResult, dashboardResult, historyResult, callbacksResult] = await Promise.all([
    supabase.rpc("get_agent_home"),
    supabase.rpc("get_agent_dashboard"),
    supabase.rpc("get_agent_history"),
    supabase.rpc("get_agent_callbacks"),
  ]);

  if (homeResult.error || !homeResult.data) {
    return (
      <main className="mx-auto max-w-3xl px-5 py-16">
        <h1 className="text-2xl font-semibold">Could not load your desk</h1>
        <p className="mt-2 text-muted">{homeResult.error?.message ?? "Please refresh and try again."}</p>
      </main>
    );
  }

  return (
    <>
      <Heartbeat />
      <AppHeader
        name={profile.full_name}
        role="Agent"
        eyebrow="Agent desk"
        page={`agent-${tab}`}
        tabs={tabs}
        currentTab={tab}
        basePath="/agent"
      />
      <AgentDesk
        tab={tab}
        initialHome={homeResult.data as AgentHome}
        dashboard={(dashboardResult.data as DayMetrics) ?? emptyMetrics}
        history={(historyResult.data as AgentHistoryRow[]) ?? []}
        callbacks={(callbacksResult.data as AgentCallbackRow[]) ?? []}
      />
    </>
  );
}

const emptyMetrics: DayMetrics = {
  unique_leads: 0,
  callback_leads: 0,
  handled_leads: 0,
  unique_orders: 0,
  callback_orders: 0,
  orders: 0,
  answered_calls: 0,
  total_calls: 0,
  unique_calls: 0,
  todays_callbacks: 0,
  past_callbacks_done: 0,
  conversion: null,
};
