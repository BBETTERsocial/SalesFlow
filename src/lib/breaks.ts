import type { BreakType } from "@/lib/types";

export const BREAK_OPTIONS: { id: BreakType; label: string; minutes: number }[] = [
  { id: "break_1", label: "Break", minutes: 30 },
  { id: "lunch", label: "Lunch Break", minutes: 35 },
  { id: "follow_up_ndr", label: "Follow up and NDR", minutes: 30 },
  { id: "meeting", label: "Meeting Break", minutes: 15 },
];

const BREAK_LABELS: Record<BreakType, string> = {
  break_1: "Break",
  break_2: "Break 2",
  lunch: "Lunch Break",
  follow_up_ndr: "Follow up and NDR",
  meeting: "Meeting Break",
};

export function breakLabel(type: string | null | undefined) {
  if (!type) return "Break";
  return BREAK_LABELS[type as BreakType] ?? "Break";
}

export function isResumableBreak(type: string | null | undefined) {
  return type === "break_1";
}
