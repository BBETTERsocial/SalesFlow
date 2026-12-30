import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type { SessionProfile } from "@/lib/types";

export async function getSessionProfile() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const userId = data?.claims?.sub;

  if (!userId) {
    return { supabase, profile: null };
  }

  const { data: profile, error } = await supabase.rpc("get_session_profile");
  if (error || !profile) {
    return { supabase, profile: null };
  }

  return { supabase, profile: profile as SessionProfile };
}

export async function requireProfile() {
  const { supabase, profile } = await getSessionProfile();

  if (!profile) {
    redirect("/login");
  }

  if (profile.approval_status === "PENDING") {
    redirect("/pending");
  }

  if (!profile.is_active) {
    await supabase.rpc("record_agent_logout");
    await supabase.auth.signOut({ scope: "local" });
    redirect("/login?disabled=1");
  }

  return { supabase, profile };
}
