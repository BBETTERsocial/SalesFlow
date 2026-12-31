import { NextResponse } from "next/server";
import { requireProfile } from "@/lib/auth";

export async function GET(request: Request) {
  const { supabase, profile } = await requireProfile();
  if (profile.role !== "admin") return NextResponse.json({ error: "Admin access only" }, { status: 403 });

  const params = new URL(request.url).searchParams;
  const assigned = params.get("assigned") === "true";
  const page = Math.max(1, Number(params.get("page") ?? "1") || 1);
  const query = params.get("query");
  const agentId = params.get("agent");
  const status = params.get("status");
  const product = params.get("product");
  const { data, error } = await supabase.rpc("get_admin_leads", {
    p_assigned: assigned,
    p_page: page,
    p_limit: 20,
    p_query: query,
    p_agent_id: agentId || null,
    p_status: status || null,
    p_product: product || null,
  });
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json(data);
}
