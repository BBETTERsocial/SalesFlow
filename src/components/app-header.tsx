"use client";

import { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { GuideButton } from "@/components/guide-button";
import { LeaderboardButton } from "@/components/leaderboard-button";

export function AppHeader({
  name,
  role,
  eyebrow,
  page,
  tabs,
  currentTab,
  onTabChange,
}: {
  name: string;
  role: string;
  eyebrow: string;
  page: string;
  tabs: { id: string; label: string }[];
  currentTab: string;
  onTabChange: (tab: string) => void;
}) {
  const [leaderboardOpen, setLeaderboardOpen] = useState(false);

  async function signOut() {
    const supabase = createClient();
    await supabase.auth.signOut();
    window.location.assign("/login");
  }

  return (
    <header className="border-b border-line bg-surface">
      <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-3 px-5 py-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-brand">{eyebrow}</p>
          <h1 className="font-[family-name:var(--font-display)] text-2xl">SalesFlow</h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <GuideButton page={page} />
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
      <nav className="mx-auto flex w-full max-w-6xl flex-wrap gap-2 px-5 pb-4">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => onTabChange(tab.id)}
            className={`rounded-full px-4 py-2 text-sm font-semibold ${
              !leaderboardOpen && currentTab === tab.id ? "bg-brand text-white" : "border border-line"
            }`}
          >
            {tab.label}
          </button>
        ))}
        <LeaderboardButton variant="tab" onOpenChange={setLeaderboardOpen} />
      </nav>
    </header>
  );
}
