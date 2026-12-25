import { NextResponse } from "next/server";
import { requireProfile } from "@/lib/auth";

export async function GET() {
  const { supabase, profile } = await requireProfile();
  if (profile.role !== "admin") return NextResponse.json({ error: "Admin access only" }, { status: 403 });
  const { data, error } = await supabase.rpc("get_admin_dashboard");
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json(data);
}
