import { NextResponse } from "next/server";
import { requireProfile } from "@/lib/auth";

export async function GET(request: Request) {
  const { supabase } = await requireProfile();
  const range = new URL(request.url).searchParams.get("range") ?? "today";
  const { data, error } = await supabase.rpc("get_leaderboard", { p_range: range });
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json(data);
}
