import { NextResponse } from "next/server";
import { requireProfile } from "@/lib/auth";

export async function POST() {
  const { supabase, profile } = await requireProfile();
  if (profile.role !== "agent") return NextResponse.json({ error: "Agent access only" }, { status: 403 });

  const { data, error } = await supabase.rpc("fetch_lead");
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json(data);
}
