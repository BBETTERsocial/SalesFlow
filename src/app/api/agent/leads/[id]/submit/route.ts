import { NextResponse } from "next/server";
import { requireProfile } from "@/lib/auth";
import type { AgentHome } from "@/lib/types";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { supabase, profile } = await requireProfile();
  if (profile.role !== "agent") return NextResponse.json({ error: "Agent access only" }, { status: 403 });

  const { id } = await params;
  const body = (await request.json().catch(() => ({}))) as {
    outcome?: string;
    remark?: string;
    callback_at?: string | null;
    order_ref?: string | null;
    idempotency_key?: string;
  };

  const { data: home, error: homeError } = await supabase.rpc("get_agent_home");
  if (homeError) return NextResponse.json({ error: homeError.message }, { status: 400 });
  const active = (home as AgentHome).active_lead;
  if (!active || String(active.lead_id) !== id) {
    return NextResponse.json({ error: "That lead is not the active locked lead." }, { status: 409 });
  }

  if (!body.outcome || !["callback", "order_confirmed", "no_answer", "not_interested"].includes(body.outcome)) {
    return NextResponse.json({ error: "Choose Ordered, Not Answered, Call Back, or Not Interested." }, { status: 400 });
  }

  const { data, error } = await supabase.rpc("save_outcome", {
    p_outcome: body.outcome,
    p_remark: body.remark ?? "",
    p_idempotency_key: body.idempotency_key ?? crypto.randomUUID(),
    p_callback_at: body.callback_at ?? null,
    p_order_ref: body.order_ref ?? null,
  });
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json(data);
}
