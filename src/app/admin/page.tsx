import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AdminDesk } from "@/components/admin-desk";
import { Heartbeat } from "@/components/heartbeat";
import { SessionSync } from "@/components/session-sync";
import { requireProfile } from "@/lib/auth";
import type { AgentAnalyticsData } from "@/components/agent-analytics";
import type { AdminAgentsResponse, AdminCallbackRow, AdminDashboard, AdminLeadsResponse } from "@/lib/types";

const tabs = ["db", "agents", "leads", "callbacks"] as const;

export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}): Promise<Metadata> {
  const { tab } = await searchParams;
  const titles: Record<string, string> = {
    db: "Dashboard",
    agents: "Agents",
    leads: "Leads",
    callbacks: "Call Backs",
  };
  const title = tab && Object.hasOwn(titles, tab) ? titles[tab] : "Dashboard";
  return { title: `${title} | SalesFlow` };
}

export default async function AdminPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string; assigned?: string; scope?: string; date?: string; page?: string }>;
}) {
  const { supabase, profile } = await requireProfile();
  if (profile.role !== "admin") redirect("/agent");

  const params = await searchParams;
  const tab = tabs.includes(params.tab as (typeof tabs)[number]) ? params.tab! : "db";
  const assigned = params.assigned === "1";
  const callbackScope = params.scope === "past" ? "past" : "today";
  const callbackDate = params.date ?? "";
  const page = Math.max(1, Number(params.page ?? "1") || 1);
  const emptyLeads: AdminLeadsResponse = { total: 0, page: 1, limit: 20, rows: [] };

  const [dashboardResult, agentsResult, leadsResult, callbacksResult, analyticsResult] = await Promise.all([
    supabase.rpc("get_admin_dashboard"),
    supabase.rpc("get_admin_agents", { p_page: tab === "agents" ? page : 1, p_limit: tab === "agents" ? 20 : 50 }),
    tab === "leads"
      ? supabase.rpc("get_admin_leads", { p_assigned: assigned, p_page: page, p_limit: 20 })
      : Promise.resolve({ data: emptyLeads, error: null }),
    supabase.rpc("get_admin_callbacks", {
      p_scope: callbackScope,
      p_date: callbackDate || null,
    }),
    supabase.rpc("get_admin_analytics"),
  ]);

  if (dashboardResult.error || !dashboardResult.data) {
    return (
      <main className="card mx-auto mt-16 max-w-3xl p-6">
        <h1 className="text-2xl font-semibold">Could not load admin overview</h1>
        <p className="mt-2 text-muted">{dashboardResult.error?.message ?? "Please refresh and try again."}</p>
      </main>
    );
  }

  return (
    <>
      <Heartbeat />
      <SessionSync userId={profile.id} />
      <AdminDesk
        initialTab={tab}
        name={profile.full_name}
        dashboard={dashboardResult.data as AdminDashboard}
        agents={(agentsResult.data as AdminAgentsResponse) ?? { pending: [], total: 0, rows: [] }}
        leads={(leadsResult.data as AdminLeadsResponse) ?? emptyLeads}
        callbacks={(callbacksResult.data as AdminCallbackRow[]) ?? []}
        analytics={analyticsResult.error ? null : (analyticsResult.data as AgentAnalyticsData | null)}
        assigned={assigned}
        callbackScope={callbackScope}
        callbackDate={callbackDate}
        page={page}
      />
    </>
  );
}
