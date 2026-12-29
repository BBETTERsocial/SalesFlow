export function formatIst(value: string | null | undefined) {
  if (!value) return "—";
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(value));
}

export function formatIstTime(value: string | null | undefined) {
  if (!value) return "—";
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(value));
}

export function formatDuration(totalSeconds: number | null | undefined) {
  const seconds = Math.max(0, Math.floor(Number(totalSeconds ?? 0)));
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const rest = seconds % 60;
  if (hours > 0) return `${hours}h ${String(minutes).padStart(2, "0")}m`;
  return `${minutes}m ${String(rest).padStart(2, "0")}s`;
}

export function formatClock(totalSeconds: number) {
  const seconds = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const rest = seconds % 60;
  if (hours > 0) {
    return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}:${String(rest).padStart(2, "0")}`;
  }
  return `${String(minutes).padStart(2, "0")}:${String(rest).padStart(2, "0")}`;
}

export function istToday() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
}

export function formatInr(value: number | string | null | undefined) {
  const amount = Number(value ?? 0);
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(amount);
}

export function outcomeLabel(outcome: string) {
  const labels: Record<string, string> = {
    callback: "Callback",
    order_confirmed: "Order confirmed",
    no_answer: "No answer",
    not_interested: "Not interested",
    wrong_number: "Wrong number",
    other: "Others",
  };
  return labels[outcome] ?? outcome;
}

export function statusLabel(status: string) {
  const labels: Record<string, string> = {
    new: "New",
    assigned: "In Progress",
    callback_scheduled: "Call Back",
    retry_scheduled: "Not Answered",
    closed_won: "Ordered",
    not_interested: "Not Interested",
    unreachable: "Unreachable",
    closed_other: "Other",
    admin_review: "Admin Review",
    missed: "Missed",
    MISSED: "Missed",
    invalid_phone: "Invalid Phone",
    do_not_contact: "Do Not Contact",
    ORDERED: "Ordered",
    NOT_ANSWERED: "Not Answered",
    CALL_BACK: "Call Back",
    NOT_INTERESTED: "Not Interested",
    OTHER: "Other",
    UNREACHABLE: "Unreachable",
    IN_PROGRESS: "In Progress",
  };
  return labels[status] ?? status.replaceAll("_", " ");
}
