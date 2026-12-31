import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AgentDesk } from "@/components/agent-desk";
import type { AgentAnalyticsData } from "@/components/agent-analytics";
import { Heartbeat } from "@/components/heartbeat";
import { SessionSync } from "@/components/session-sync";
import { requireProfile } from "@/lib/auth";
import type { AgentCallbackRow, AgentHistoryRow, AgentHome, DayMetrics } from "@/lib/types";

const tabs = ["db", "active", "history", "callbacks"] as const;

export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}): Promise<Metadata> {
  const { tab } = await searchParams;
  const titles: Record<string, string> = {
    db: "Dashboard",
    active: "Active",
    history: "History",
    callbacks: "Call Backs",
  };
  const title = tab && Object.hasOwn(titles, tab) ? titles[tab] : "Dashboard";
  return { title: `${title} | SalesFlow` };
}

export default async function AgentPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const { supabase, profile } = await requireProfile();
  if (profile.role !== "agent") redirect("/admin");
  await supabase.rpc("record_agent_login");

  const params = await searchParams;
  const tab = tabs.includes(params.tab as (typeof tabs)[number]) ? params.tab! : "db";

  const [homeResult, dashboardResult, historyResult, callbacksResult, analyticsResult] = await Promise.all([
    supabase.rpc("get_agent_home"),
    supabase.rpc("get_agent_dashboard"),
    supabase.rpc("get_agent_history"),
    supabase.rpc("get_agent_callbacks"),
    supabase.rpc("get_agent_analytics"),
  ]);

  if (homeResult.error || !homeResult.data) {
    return (
      <main className="card mx-auto mt-16 max-w-3xl p-6">
        <h1 className="text-2xl font-semibold">Could not load your desk</h1>
        <p className="mt-2 text-muted">{homeResult.error?.message ?? "Please refresh and try again."}</p>
      </main>
    );
  }

  return (
    <>
      <Heartbeat />
      <SessionSync userId={profile.id} />
      <AgentDesk
        initialTab={tab}
        name={profile.full_name}
        initialHome={homeResult.data as AgentHome}
        dashboard={(dashboardResult.data as DayMetrics) ?? emptyMetrics}
        history={(historyResult.data as AgentHistoryRow[]) ?? []}
        callbacks={(callbacksResult.data as AgentCallbackRow[]) ?? []}
        analytics={analyticsResult.error ? null : (analyticsResult.data as AgentAnalyticsData | null)}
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
