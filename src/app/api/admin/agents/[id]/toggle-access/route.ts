import { NextResponse } from "next/server";
import { requireProfile } from "@/lib/auth";

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { supabase, profile } = await requireProfile();
  if (profile.role !== "admin") return NextResponse.json({ error: "Admin access only" }, { status: 403 });

  const { id } = await params;
  const body = (await request.json().catch(() => ({}))) as { is_active?: boolean };
  if (typeof body.is_active !== "boolean") {
    return NextResponse.json({ error: "is_active is required" }, { status: 400 });
  }

  const { data, error } = await supabase.rpc("admin_set_agent_active", {
    p_agent_id: id,
    p_is_active: body.is_active,
    p_reason: body.is_active ? "Admin enabled agent access" : "Admin disabled agent access",
  });
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json(data);
}
