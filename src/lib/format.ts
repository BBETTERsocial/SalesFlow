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
  return status.replaceAll("_", " ");
}
