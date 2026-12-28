"use client";

import { useEffect, useState } from "react";
import { Check, Copy } from "lucide-react";
import { Button } from "@/components/ui/primitives";

export function CopyPhoneButton({ phone }: { phone: string }) {
  const [result, setResult] = useState<"idle" | "copied" | "error">("idle");

  useEffect(() => {
    if (result === "idle") return;
    const timer = window.setTimeout(() => setResult("idle"), 2000);
    return () => window.clearTimeout(timer);
  }, [result]);

  async function copy() {
    try {
      let copied = false;
      if (navigator.clipboard?.writeText) {
        try {
          await navigator.clipboard.writeText(phone);
          copied = true;
        } catch {
          // Try the fallback when the browser blocks clipboard access.
        }
      }
      if (!copied) {
        const textarea = document.createElement("textarea");
        const focused = document.activeElement as HTMLElement | null;
        textarea.value = phone;
        textarea.setAttribute("readonly", "");
        textarea.style.position = "fixed";
        textarea.style.opacity = "0";
        document.body.appendChild(textarea);
        try {
          textarea.select();
          if (!document.execCommand("copy")) throw new Error("Copy failed");
        } finally {
          textarea.remove();
          focused?.focus();
        }
      }
      setResult("copied");
    } catch {
      setResult("error");
    }
  }

  const label = result === "copied" ? "Phone number copied" : result === "error" ? "Could not copy phone number" : "Copy phone number";

  return (
    <>
      <Button size="icon" onClick={() => void copy()} aria-label={label} title={label}>
        {result === "copied" ? (
          <Check className="h-4 w-4 text-ok" strokeWidth={1.75} aria-hidden="true" />
        ) : (
          <Copy className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
        )}
      </Button>
      <span className={result === "error" ? "text-xs text-danger" : "sr-only"} role="status">
        {result === "idle" ? "" : label}
      </span>
    </>
  );
}
