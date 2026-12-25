import { NextResponse } from "next/server";
import { requireProfile } from "@/lib/auth";

export async function GET(request: Request) {
  const { supabase, profile } = await requireProfile();
  if (profile.role !== "admin") return NextResponse.json({ error: "Admin access only" }, { status: 403 });

  const params = new URL(request.url).searchParams;
  const page = Number(params.get("page") ?? "1");
  const limit = Number(params.get("limit") ?? "20");
  const { data, error } = await supabase.rpc("get_admin_agents", {
    p_page: Number.isFinite(page) ? page : 1,
    p_limit: Number.isFinite(limit) ? limit : 20,
  });
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json(data);
}
