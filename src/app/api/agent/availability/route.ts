import { NextResponse } from "next/server";
import { requireProfile } from "@/lib/auth";

export async function PATCH(request: Request) {
  const { supabase, profile } = await requireProfile();
  if (profile.role !== "agent") return NextResponse.json({ error: "Agent access only" }, { status: 403 });

  const body = (await request.json().catch(() => ({}))) as { availability?: string };
  const presence =
    body.availability === "BREAK" || body.availability === "on_break"
      ? "on_break"
      : body.availability === "AVAILABLE" || body.availability === "available"
        ? "available"
        : null;

  if (!presence) {
    return NextResponse.json({ error: "availability must be AVAILABLE or BREAK" }, { status: 400 });
  }

  const { data, error } = await supabase.rpc("set_presence", { p_presence: presence });
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json(data);
}
