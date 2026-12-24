import { redirect } from "next/navigation";
import { AgentDesk } from "@/components/agent-desk";
import { AppHeader } from "@/components/app-header";
import { Heartbeat } from "@/components/heartbeat";
import { requireProfile } from "@/lib/auth";
import type { AgentHome } from "@/lib/types";

export default async function AgentPage() {
  const { supabase, profile } = await requireProfile();

  if (profile.role !== "agent") {
    redirect("/admin");
  }

  const { data, error } = await supabase.rpc("get_agent_home");

  if (error || !data) {
    return (
      <main className="mx-auto max-w-3xl px-5 py-16">
        <h1 className="text-2xl font-semibold">Could not load your desk</h1>
        <p className="mt-2 text-muted">{error?.message ?? "Please refresh and try again."}</p>
      </main>
    );
  }

  return (
    <>
      <Heartbeat />
      <AppHeader name={profile.full_name} role="Agent" eyebrow="Call desk" />
      <AgentDesk initialHome={data as AgentHome} />
    </>
  );
}
