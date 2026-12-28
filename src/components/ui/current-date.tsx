"use client";

import { useEffect, useState } from "react";
import { CalendarDays } from "lucide-react";

function today() {
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(new Date());
}

export function CurrentDate() {
  const [date, setDate] = useState(today);

  useEffect(() => {
    const update = () => setDate(today());
    update();
    const timer = window.setInterval(update, 60000);
    return () => window.clearInterval(timer);
  }, []);

  return (
    <span className="inline-flex items-center gap-2 text-[13px] text-muted tabular-nums" suppressHydrationWarning>
      <CalendarDays className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
      <span suppressHydrationWarning>{date}</span>
    </span>
  );
}
