"use client";

import { CircleHelp } from "lucide-react";
import { guides } from "@/lib/guides";
import { Dropdown } from "@/components/ui/primitives";

export function GuideButton({ page }: { page: string }) {
  const items = guides[page] ?? ["This page follows the outbound calling workflow."];

  return (
    <Dropdown
      label="Guide"
      triggerClassName="btn btn-ghost btn-sm"
      trigger={
        <>
          <CircleHelp className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
          Guide
        </>
      }
    >
      {() => (
        <div className="w-80 max-w-[calc(100vw-2rem)] p-3">
          <p className="text-sm font-medium">How this page works</p>
          <ul className="mt-2 list-disc space-y-2 pl-4 text-[13px] leading-5 text-muted">
            {items.map((item) => <li key={item}>{item}</li>)}
          </ul>
        </div>
      )}
    </Dropdown>
  );
}
