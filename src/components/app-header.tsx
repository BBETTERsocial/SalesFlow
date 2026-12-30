"use client";

import { Fragment, useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import Image from "next/image";
import {
  CalendarClock,
  ChevronRight,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  PhoneCall,
  Users,
  ContactRound,
  X,
  type LucideIcon,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { recordAgentLogout } from "@/lib/agent-session";
import { GuideButton } from "@/components/guide-button";
import { LeaderboardButton } from "@/components/leaderboard-button";
import { Button, cx, initials } from "@/components/ui/primitives";

const sidebarKey = "salesflow-sidebar-collapsed";
const sidebarEvent = "salesflow-sidebar-change";
let fallbackCollapsed = false;

function subscribeSidebar(callback: () => void) {
  window.addEventListener("storage", callback);
  window.addEventListener(sidebarEvent, callback);
  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener(sidebarEvent, callback);
  };
}

function getSidebarCollapsed() {
  try {
    return window.localStorage.getItem(sidebarKey) === "true";
  } catch {
    return fallbackCollapsed;
  }
}

function toggleSidebar() {
  const next = !getSidebarCollapsed();
  fallbackCollapsed = next;
  try {
    window.localStorage.setItem(sidebarKey, String(next));
  } catch {
    // Keep the preference for this session if browser storage is unavailable.
  }
  window.dispatchEvent(new Event(sidebarEvent));
}

export function Brand({ showName = true }: { showName?: boolean }) {
  return (
    <div className="flex items-center gap-2.5">
      <Image src="/salesflow-logo.png" alt="" width={32} height={32} className="h-8 w-8 shrink-0 rounded-lg" priority />
      {showName ? <span className="sidebar-text text-[16px] font-semibold tracking-tight">SalesFlow</span> : null}
    </div>
  );
}

type ShellProps = {
  name: string;
  role: string;
  eyebrow: string;
  page: string;
  tabs: { id: string; label: string; badge?: number }[];
  currentTab: string;
  onTabChange: (tab: string) => void;
};

export function Sidebar({
  name,
  role,
  eyebrow,
  tabs,
  currentTab,
  onTabChange,
  collapsed,
  onCloseMobile,
  leaderboardOpen,
  setLeaderboardOpen,
}: Omit<ShellProps, "page"> & {
  collapsed: boolean;
  onCloseMobile: () => void;
  leaderboardOpen: boolean;
  setLeaderboardOpen: (open: boolean) => void;
}) {
  const icons: Record<string, LucideIcon> = {
    db: LayoutDashboard,
    active: PhoneCall,
    history: History,
    callbacks: CalendarClock,
    agents: Users,
    leads: ContactRound,
  };

  async function signOut() {
    const supabase = createClient();
    await recordAgentLogout(supabase);
    await supabase.auth.signOut({ scope: "local" });
    window.location.assign("/login");
  }

  return (
    <aside id="app-sidebar" className="app-sidebar" aria-label="Sidebar">
      <div className="sidebar-brand flex h-14 shrink-0 items-center justify-between border-b border-line px-4">
        <a
          href={role === "Admin" ? "/admin?tab=db" : "/agent?tab=db"}
          aria-label="SalesFlow dashboard"
          title="Go to Dashboard"
          className="rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
          onClick={(event) => {
            if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
            event.preventDefault();
            setLeaderboardOpen(false);
            onTabChange("db");
            onCloseMobile();
            window.scrollTo(0, 0);
          }}
        >
          <Brand />
        </a>
        <Button variant="ghost" size="icon" className="lg:!hidden" onClick={onCloseMobile} aria-label="Close navigation">
          <X className="h-4 w-4" />
        </Button>
      </div>

      <div className="flex-1 overflow-y-auto px-3 py-5">
        <p className="sidebar-text mb-2 px-3 text-xs font-medium text-muted-2">{eyebrow}</p>
        <nav aria-label="Main navigation" className="space-y-1">
          {tabs.map((tab, index) => {
            const Icon = icons[tab.id] ?? LayoutDashboard;
            const active = !leaderboardOpen && currentTab === tab.id;
            const group = tab.id === "leads" ? "Customer records" : tab.id === "history" ? "Customer records" : null;
            return (
              <Fragment key={tab.id}>
              {group && index > 0 ? (
                <div className={collapsed ? "lg:pt-0 pt-5" : "pt-5"}>
                  <div className="sidebar-group-divider" aria-hidden="true" />
                  <p className="sidebar-text mb-2 px-3 text-xs font-medium text-muted-2">{group}</p>
                </div>
              ) : null}
              <button
                key={tab.id}
                type="button"
                title={collapsed ? `${tab.label}${tab.badge ? ` (${tab.badge} pending approvals)` : ""}` : undefined}
                aria-current={active ? "page" : undefined}
                aria-label={tab.badge ? `${tab.label}, ${tab.badge} pending ${tab.badge === 1 ? "approval" : "approvals"}` : tab.label}
                onClick={() => {
                  onTabChange(tab.id);
                  onCloseMobile();
                }}
                className={cx("sidebar-link relative", active && "active")}
              >
                <Icon strokeWidth={1.75} aria-hidden="true" />
                <span className="sidebar-text">{tab.label}</span>
                {tab.badge ? (
                  <span
                    className="sidebar-badge ml-auto inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-amber-100 px-1.5 text-[11px] font-medium text-warn tabular-nums"
                    aria-label={`${tab.badge} pending approvals`}
                    title={`${tab.badge} pending approvals`}
                  >
                    {tab.badge > 99 ? "99+" : tab.badge}
                  </span>
                ) : null}
              </button>
              </Fragment>
            );
          })}
          <LeaderboardButton variant="tab" collapsed={collapsed} onOpenChange={setLeaderboardOpen} />
        </nav>
      </div>

      <div className="shrink-0 border-t border-line p-3">
        <div className={cx("flex w-full items-center gap-2 rounded-lg p-2 text-left", collapsed && "lg:justify-center lg:px-0")}>
          <span className="avatar">{initials(name)}</span>
          <span className="sidebar-text min-w-0 flex-1">
            <span className="block truncate text-[13px] font-medium text-ink">{name}</span>
            {name.trim().toLowerCase() !== role.toLowerCase() ? <span className="block text-xs text-muted">{role}</span> : null}
          </span>
        </div>
        <button
          type="button"
          onClick={signOut}
          className="sidebar-link mt-1"
          aria-label="Sign out"
          title={collapsed ? "Sign out" : undefined}
        >
          <LogOut strokeWidth={1.75} aria-hidden="true" />
          <span className="sidebar-text">Sign out</span>
        </button>
      </div>
    </aside>
  );
}

export function AppHeader({
  role,
  page,
  currentLabel,
  onOpenMobile,
  mobileOpen,
  collapsed,
  onToggleCollapse,
}: {
  role: string;
  page: string;
  currentLabel: string;
  onOpenMobile: () => void;
  mobileOpen: boolean;
  collapsed: boolean;
  onToggleCollapse: () => void;
}) {
  return (
    <header className="sticky top-0 z-20 flex h-14 items-center border-b border-line bg-surface">
      <div className="app-header-inner">
      <div className="flex min-w-0 items-center gap-2">
        <Button
          variant="ghost"
          size="icon"
          className="-ml-2 !hidden lg:!inline-flex"
          onClick={onToggleCollapse}
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          aria-expanded={!collapsed}
          aria-controls="app-sidebar"
          title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
        >
          {collapsed ? <PanelLeftOpen className="h-4 w-4" strokeWidth={1.75} /> : <PanelLeftClose className="h-4 w-4" strokeWidth={1.75} />}
        </Button>
        <span className="mr-1 hidden h-4 w-px bg-line lg:block" aria-hidden="true" />
        <Button variant="ghost" size="icon" className="lg:!hidden" onClick={onOpenMobile} aria-label="Open navigation" aria-expanded={mobileOpen} aria-controls="app-sidebar">
          <Menu className="h-5 w-5" strokeWidth={1.75} />
        </Button>
        <span className="hidden text-[13px] text-muted sm:inline">{role}</span>
        <ChevronRight className="hidden h-3.5 w-3.5 text-muted sm:block" aria-hidden="true" />
        <span className="truncate text-[13px] font-medium">{currentLabel}</span>
      </div>
      <div className="flex items-center gap-3">
        <GuideButton page={page} />
      </div>
      </div>
    </header>
  );
}

export function DeskShell({ children, ...props }: ShellProps & { children: ReactNode }) {
  const collapsed = useSyncExternalStore(subscribeSidebar, getSidebarCollapsed, () => false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [leaderboardOpen, setLeaderboardOpen] = useState(false);

  useEffect(() => {
    if (!mobileOpen) return;
    function key(event: KeyboardEvent) {
      if (event.key === "Escape" && !leaderboardOpen) setMobileOpen(false);
    }
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  }, [mobileOpen, leaderboardOpen]);

  const currentLabel = leaderboardOpen
    ? "Leaderboard"
    : props.tabs.find((tab) => tab.id === props.currentTab)?.label ?? "Dashboard";

  useEffect(() => {
    document.title = `${currentLabel} | SalesFlow`;
  }, [currentLabel, props.page]);

  return (
    <div className="app-shell" data-collapsed={collapsed} data-mobile-open={mobileOpen}>
      {mobileOpen ? (
        <div className="fixed inset-0 z-30 bg-gray-950/40 lg:hidden" onClick={() => setMobileOpen(false)} aria-hidden="true" />
      ) : null}
      <Sidebar
        {...props}
        collapsed={collapsed}
        onCloseMobile={() => setMobileOpen(false)}
        leaderboardOpen={leaderboardOpen}
        setLeaderboardOpen={setLeaderboardOpen}
      />
      <div className="app-content">
        <AppHeader
          role={props.role}
          page={props.page}
          currentLabel={currentLabel}
          onOpenMobile={() => setMobileOpen(true)}
          mobileOpen={mobileOpen}
          collapsed={collapsed}
          onToggleCollapse={toggleSidebar}
        />
        <main className="app-main">{children}</main>
      </div>
    </div>
  );
}
