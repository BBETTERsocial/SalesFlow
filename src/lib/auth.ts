import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export async function requireProfile() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const userId = data?.claims?.sub;

  if (!userId) {
    redirect("/login");
  }

  const { data: profile, error } = await supabase
    .from("profiles")
    .select("id, full_name, email, role, is_active, presence")
    .eq("id", userId)
    .single();

  if (error || !profile || !profile.is_active) {
    redirect("/login");
  }

  return { supabase, profile };
}
