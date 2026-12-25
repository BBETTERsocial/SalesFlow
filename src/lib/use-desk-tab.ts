"use client";

import { useEffect, useState } from "react";

export function useDeskTab(initialTab: string, validTabs: readonly string[], basePath: string) {
  const [tab, setTab] = useState(initialTab);
  const tabKey = validTabs.join("|");

  useEffect(() => {
    const allowed = tabKey.split("|");
    function onPop() {
      const next = new URLSearchParams(window.location.search).get("tab") ?? allowed[0];
      setTab(allowed.includes(next) ? next : allowed[0]);
    }
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, [tabKey]);

  function changeTab(next: string) {
    const allowed = tabKey.split("|");
    if (!allowed.includes(next) || next === tab) return;
    setTab(next);
    const url = new URL(window.location.href);
    url.pathname = basePath;
    url.search = "";
    url.searchParams.set("tab", next);
    window.history.pushState({ tab: next }, "", `${url.pathname}${url.search}`);
    window.scrollTo(0, 0);
  }

  return { tab, changeTab };
}
