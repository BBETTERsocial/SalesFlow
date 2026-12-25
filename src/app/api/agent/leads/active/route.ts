import { NextResponse } from "next/server";
import { requireProfile } from "@/lib/auth";
import type { AgentHome } from "@/lib/types";

export async function GET() {
  const { supabase, profile } = await requireProfile();
  if (profile.role !== "agent") return NextResponse.json({ error: "Agent access only" }, { status: 403 });

  const { data, error } = await supabase.rpc("get_agent_home");
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json((data as AgentHome).active_lead);
}
