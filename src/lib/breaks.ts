import type { BreakType } from "@/lib/types";

export const BREAK_OPTIONS: { id: BreakType; label: string; minutes: number }[] = [
  { id: "break_1", label: "Break 1", minutes: 15 },
  { id: "break_2", label: "Break 2", minutes: 15 },
  { id: "lunch", label: "Lunch Break", minutes: 35 },
  { id: "follow_up_ndr", label: "Follow up and NDR", minutes: 30 },
  { id: "meeting", label: "Meeting Break", minutes: 15 },
];

export function breakLabel(type: string | null | undefined) {
  return BREAK_OPTIONS.find((item) => item.id === type)?.label ?? "Break";
}
