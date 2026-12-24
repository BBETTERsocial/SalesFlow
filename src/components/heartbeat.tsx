"use client";

import { useEffect } from "react";
import { createClient } from "@/lib/supabase/client";

export function Heartbeat() {
  useEffect(() => {
    const supabase = createClient();
    const ping = () => {
      void supabase.rpc("heartbeat");
    };
    ping();
    const timer = window.setInterval(ping, 60000);
    return () => window.clearInterval(timer);
  }, []);

  return null;
}
