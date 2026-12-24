"use client";

import { createClient } from "@/lib/supabase/client";

export function AppHeader({
  name,
  role,
  eyebrow,
}: {
  name: string;
  role: string;
  eyebrow: string;
}) {
  async function signOut() {
    const supabase = createClient();
    await supabase.auth.signOut();
    window.location.assign("/login");
  }

  return (
    <header className="border-b border-line bg-surface/90 backdrop-blur">
      <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-3 px-5 py-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-brand">
            {eyebrow}
          </p>
          <h1 className="font-[family-name:var(--font-display)] text-2xl">
            SalesFlow
          </h1>
        </div>
        <div className="flex items-center gap-3">
          <div className="text-right">
            <p className="font-semibold">{name}</p>
            <p className="text-sm capitalize text-muted">{role}</p>
          </div>
          <button
            className="rounded-full border border-line px-4 py-2 text-sm font-semibold"
            onClick={signOut}
            type="button"
          >
            Sign out
          </button>
        </div>
      </div>
    </header>
  );
}
