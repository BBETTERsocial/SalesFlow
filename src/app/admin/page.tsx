import { redirect } from "next/navigation";
import { AdminDesk } from "@/components/admin-desk";
import { AppHeader } from "@/components/app-header";
import { Heartbeat } from "@/components/heartbeat";
import { requireProfile } from "@/lib/auth";
import type { AdminFollowup, AdminOverview, LeadRow } from "@/lib/types";

export default async function AdminPage() {
  const { supabase, profile } = await requireProfile();

  if (profile.role !== "admin") {
    redirect("/agent");
  }

  const [overviewResult, leadsResult, followupsResult] = await Promise.all([
    supabase.rpc("get_admin_overview"),
    supabase.rpc("admin_search_leads", { p_query: "", p_limit: 20, p_offset: 0 }),
    supabase.rpc("admin_list_followups"),
  ]);

  if (overviewResult.error || !overviewResult.data) {
    return (
      <main className="mx-auto max-w-3xl px-5 py-16">
        <h1 className="text-2xl font-semibold">Could not load admin overview</h1>
        <p className="mt-2 text-muted">
          {overviewResult.error?.message ?? "Please refresh and try again."}
        </p>
      </main>
    );
  }

  return (
    <>
      <Heartbeat />
      <AppHeader name={profile.full_name} role="Admin" eyebrow="Team overview" />
      <AdminDesk
        overview={overviewResult.data as AdminOverview}
        leads={((leadsResult.data as { rows?: LeadRow[] } | null)?.rows ?? []) as LeadRow[]}
        followups={(followupsResult.data as AdminFollowup[] | null) ?? []}
      />
    </>
  );
}
