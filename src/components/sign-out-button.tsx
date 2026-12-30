"use client";

import { createClient } from "@/lib/supabase/client";
import { recordAgentLogout } from "@/lib/agent-session";

export function SignOutButton() {
  async function signOut() {
    const supabase = createClient();
    await recordAgentLogout(supabase);
    await supabase.auth.signOut({ scope: "local" });
    window.location.assign("/login");
  }

  return (
    <button
      className="btn btn-secondary"
      onClick={signOut}
      type="button"
    >
      Sign out
    </button>
  );
}
