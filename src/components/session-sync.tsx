"use client";

import { useEffect } from "react";
import { createClient } from "@/lib/supabase/client";

export function SessionSync({ userId }: { userId: string }) {
  useEffect(() => {
    const supabase = createClient();
    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      const nextId = session?.user?.id ?? null;
      if (nextId !== userId) window.location.reload();
    });
    return () => data.subscription.unsubscribe();
  }, [userId]);

  return null;
}
