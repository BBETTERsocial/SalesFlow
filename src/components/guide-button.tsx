"use client";

import { useState } from "react";
import { guides } from "@/lib/guides";

export function GuideButton({ page }: { page: string }) {
  const [open, setOpen] = useState(false);
  const items = guides[page] ?? ["This page follows the outbound calling workflow."];

  return (
    <div className="relative">
      <button
        className="rounded-full border border-line px-3 py-2 text-sm font-semibold"
        type="button"
        onClick={() => setOpen((value) => !value)}
      >
        ? Guide
      </button>
      {open ? (
        <div className="absolute right-0 z-20 mt-2 w-80 rounded-2xl border border-line bg-surface p-4 shadow-lg">
          <p className="font-semibold">How this page works</p>
          <ul className="mt-3 list-disc space-y-2 pl-5 text-sm text-muted">
            {items.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
