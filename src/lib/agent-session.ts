import type { SupabaseClient } from "@supabase/supabase-js";

export async function recordAgentLogin(supabase: SupabaseClient) {
  await supabase.rpc("record_agent_login");
}

export async function recordAgentLogout(supabase: SupabaseClient) {
  await supabase.rpc("record_agent_logout");
}
