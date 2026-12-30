import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export async function POST(request: Request) {
  const body = (await request.json()) as { email?: string; password?: string };
  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({
    email: body.email?.trim() ?? "",
    password: body.password ?? "",
  });

  if (error) {
    return NextResponse.json({ error: "Email or password is incorrect." }, { status: 401 });
  }

  const { data: profile } = await supabase.rpc("get_session_profile");
  if (!profile) {
    return NextResponse.json({ error: "Profile not found." }, { status: 403 });
  }
  if (profile.approval_status === "PENDING") {
    return NextResponse.json({ error: "Waiting for Admin approval." }, { status: 403 });
  }
  if (!profile.is_active) {
    await supabase.rpc("record_agent_logout");
    await supabase.auth.signOut({ scope: "local" });
    return NextResponse.json({ error: "Account is inactive." }, { status: 403 });
  }

  if (profile.role === "agent") {
    await supabase.rpc("record_agent_login");
  }

  return NextResponse.json({ ok: true, role: profile.role });
}
