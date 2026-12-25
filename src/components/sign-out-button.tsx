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
      className="rounded-full border border-line px-4 py-2 text-sm font-semibold"
      onClick={signOut}
      type="button"
    >
      Sign out
    </button>
  );
}
