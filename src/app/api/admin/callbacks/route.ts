import { NextResponse } from "next/server";
import { requireProfile } from "@/lib/auth";

export async function GET(request: Request) {
  const { supabase, profile } = await requireProfile();
  if (profile.role !== "admin") return NextResponse.json({ error: "Admin access only" }, { status: 403 });

  const params = new URL(request.url).searchParams;
  const scope = params.get("scope") === "past" ? "past" : "today";
  const date = params.get("date");
  const { data, error } = await supabase.rpc("get_admin_callbacks", {
    p_scope: scope,
    p_date: date || null,
  });
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json(data);
}
