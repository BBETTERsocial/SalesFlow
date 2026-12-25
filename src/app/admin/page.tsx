import { redirect } from "next/navigation";
import { AdminDesk } from "@/components/admin-desk";
import { AppHeader } from "@/components/app-header";
import { Heartbeat } from "@/components/heartbeat";
import { requireProfile } from "@/lib/auth";
import type { AdminAgentsResponse, AdminCallbackRow, AdminDashboard, AdminLeadRow } from "@/lib/types";

const tabs = [
  { id: "db", label: "Dashboard" },
  { id: "agents", label: "Agents" },
  { id: "leads", label: "Leads" },
  { id: "callbacks", label: "Call Backs" },
];

export default async function AdminPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string; assigned?: string; scope?: string; date?: string; page?: string }>;
}) {
  const { supabase, profile } = await requireProfile();
  if (profile.role !== "admin") redirect("/agent");

  const params = await searchParams;
  const tab = tabs.some((item) => item.id === params.tab) ? params.tab! : "db";
  const assigned = params.assigned === "1";
  const callbackScope = params.scope === "past" ? "past" : "today";
  const callbackDate = params.date ?? "";
  const page = Math.max(1, Number(params.page ?? "1") || 1);

  const [dashboardResult, agentsResult, leadsResult, callbacksResult] = await Promise.all([
    supabase.rpc("get_admin_dashboard"),
    supabase.rpc("get_admin_agents", { p_page: page, p_limit: 20 }),
    supabase.rpc("get_admin_leads", { p_assigned: assigned }),
    supabase.rpc("get_admin_callbacks", {
      p_scope: callbackScope,
      p_date: callbackDate || null,
    }),
  ]);

  if (dashboardResult.error || !dashboardResult.data) {
    return (
      <main className="mx-auto max-w-3xl px-5 py-16">
        <h1 className="text-2xl font-semibold">Could not load admin overview</h1>
        <p className="mt-2 text-muted">{dashboardResult.error?.message ?? "Please refresh and try again."}</p>
      </main>
    );
  }

  return (
    <>
      <Heartbeat />
      <AppHeader
        name={profile.full_name}
        role="Admin"
        eyebrow="Admin"
        page={`admin-${tab}`}
        tabs={tabs}
        currentTab={tab}
        basePath="/admin"
      />
      <AdminDesk
        tab={tab}
        dashboard={dashboardResult.data as AdminDashboard}
        agents={(agentsResult.data as AdminAgentsResponse) ?? { pending: [], total: 0, rows: [] }}
        leads={(leadsResult.data as AdminLeadRow[]) ?? []}
        callbacks={(callbacksResult.data as AdminCallbackRow[]) ?? []}
        assigned={assigned}
        callbackScope={callbackScope}
        callbackDate={callbackDate}
        page={page}
      />
    </>
  );
}
