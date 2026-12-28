"use client";

import { createClient } from "@/lib/supabase/client";

export function SignOutButton() {
  async function signOut() {
    const supabase = createClient();
    await supabase.auth.signOut();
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
