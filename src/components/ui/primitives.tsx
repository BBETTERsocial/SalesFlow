"use client";

import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from "react";
import { createPortal } from "react-dom";
import { AlertCircle, CheckCircle2, Inbox, MoreHorizontal, Search, X, type LucideIcon } from "lucide-react";

export function cx(...values: (string | false | null | undefined)[]) {
  return values.filter(Boolean).join(" ");
}

export function Button({
  variant = "secondary",
  size = "md",
  className,
  type = "button",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "secondary" | "ghost" | "danger";
  size?: "sm" | "md" | "icon";
}) {
  return (
    <button
      type={type}
      className={cx("btn", `btn-${variant}`, size === "sm" && "btn-sm", size === "icon" && "btn-icon", className)}
      {...props}
    />
  );
}

export function Input({ className, ...props }: InputHTMLAttributes<HTMLInputElement>) {
  return <input className={cx("input", className)} {...props} />;
}

export function Select({ className, ...props }: SelectHTMLAttributes<HTMLSelectElement>) {
  return <select className={cx("input", className)} {...props} />;
}

export function Textarea({ className, ...props }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea className={cx("input", className)} {...props} />;
}

export function SearchInput({
  value,
  onChange,
  placeholder,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
}) {
  return (
    <div className="relative w-full sm:w-64">
      <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" strokeWidth={1.75} aria-hidden="true" />
      <Input
        type="search"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        aria-label={placeholder}
        title={`${placeholder} (press / to search)`}
        aria-keyshortcuts="/"
        className="pl-9"
      />
    </div>
  );
}

export function PageHeader({
  title,
  description,
  actions,
}: {
  title: string;
  description?: string;
  actions?: ReactNode;
}) {
  return (
    <div className="page-header">
      <div className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-1">
        <h1 className="page-title">{title}</h1>
        {description ? <p className="text-[13px] text-muted">{description}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}

export function CardHeader({
  title,
  description,
  actions,
}: {
  title: string;
  description?: string;
  actions?: ReactNode;
}) {
  return (
    <div className="card-header">
      <div className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-0.5">
        <h2 className="section-title">{title}</h2>
        {description ? <p className="text-xs text-muted">{description}</p> : null}
      </div>
      {actions}
    </div>
  );
}

export function StatCard({
  label,
  value,
  hint,
  icon: Icon,
  tone,
}: {
  label: string;
  value: string | number;
  hint?: string;
  icon: LucideIcon;
  tone?: "danger";
}) {
  const danger = tone === "danger";
  return (
    <div className={`card stat-card flex h-full flex-col p-4 ${danger ? "border-red-200 bg-red-50" : ""}`}>
      <div className="flex items-center gap-2">
        <Icon className={`h-3.5 w-3.5 shrink-0 ${danger ? "text-danger" : "text-muted"}`} strokeWidth={1.75} aria-hidden="true" />
        <p className={`text-sm font-medium ${danger ? "text-danger" : "text-[#475569]"}`}>{label}</p>
      </div>
      <div className="mt-2 flex items-end justify-between gap-2">
        <p className={`text-[28px] font-semibold leading-8 tracking-tight tabular-nums ${danger ? "text-danger" : ""}`}>{value}</p>
      </div>
      <p className="mt-1 min-h-4 text-xs leading-4 text-muted tabular-nums">{hint ?? "\u00a0"}</p>
    </div>
  );
}

export function StatusBadge({ label }: { label: string | null | undefined }) {
  const text = label || "—";
  const value = text.toLowerCase();
  let style = "bg-gray-100 text-gray-600";
  if (["ordered", "completed", "available", "done", "enabled"].includes(value)) {
    style = "bg-green-50 text-ok";
  } else if (["new", "in progress"].includes(value)) {
    style = "bg-indigo-50 text-brand-dark";
  } else if (["call back", "pending", "break", "admin review", "break 1", "break 2", "lunch break", "follow up and ndr", "meeting break"].includes(value)) {
    style = "bg-amber-50 text-warn";
  } else if (["overdue", "unreachable", "invalid phone", "do not contact", "disabled", "missed", "idle"].includes(value)) {
    style = "bg-red-50 text-danger";
  } else if (value === "not answered") {
    style = "bg-blue-50 text-info";
  }
  return (
    <span className={cx("badge", style)}>
      <span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden="true" />
      {text}
    </span>
  );
}

export function EmptyState({
  title,
  description,
  icon: Icon = Inbox,
  action,
}: {
  title: string;
  description?: string;
  icon?: LucideIcon;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center px-4 py-8 text-center">
      <Icon className="mb-2 h-5 w-5 text-muted" strokeWidth={1.75} aria-hidden="true" />
      <p className="text-sm font-medium text-ink">{title}</p>
      {description ? <p className="mt-1 max-w-sm text-[13px] text-muted">{description}</p> : null}
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}

export function FilterBar({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cx("flex flex-wrap items-center gap-2 border-b border-line px-4 py-3", className)}>{children}</div>;
}

export function Toggle({
  checked,
  onChange,
  disabled,
  label,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  disabled?: boolean;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      className="toggle"
      onClick={() => onChange(!checked)}
    >
      <span className="toggle-thumb" aria-hidden="true" />
    </button>
  );
}

export function Segmented<T extends string | number>({
  value,
  options,
  onChange,
  label,
  className,
}: {
  value: T;
  options: readonly { value: T; label: string }[];
  onChange: (value: T) => void;
  label: string;
  className?: string;
}) {
  return (
    <div className={cx("segmented", className)} role="group" aria-label={label}>
      {options.map((option) => (
        <button key={String(option.value)} type="button" aria-pressed={value === option.value} onClick={() => onChange(option.value)}>
          {option.label}
        </button>
      ))}
    </div>
  );
}

export function Dropdown({
  label,
  trigger,
  children,
  align = "right",
  direction = "down",
  triggerClassName,
}: {
  label: string;
  trigger?: ReactNode;
  children: (close: () => void) => ReactNode;
  align?: "left" | "right";
  direction?: "down" | "up";
  triggerClassName?: string;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const id = useId();

  useLayoutEffect(() => {
    if (!open) return;
    function position() {
      const trigger = triggerRef.current;
      const menu = menuRef.current;
      if (!trigger || !menu) return;
      const rect = trigger.getBoundingClientRect();
      const width = menu.offsetWidth;
      const height = menu.offsetHeight;
      let left = align === "left" ? rect.left : rect.right - width;
      left = Math.max(8, Math.min(left, window.innerWidth - width - 8));
      let top = direction === "up" ? rect.top - height - 6 : rect.bottom + 6;
      if (top + height > window.innerHeight - 8) top = rect.top - height - 6;
      if (top < 8) top = Math.min(rect.bottom + 6, window.innerHeight - height - 8);
      menu.style.left = `${left}px`;
      menu.style.top = `${Math.max(8, top)}px`;
      menu.style.visibility = "visible";
    }
    position();
    window.addEventListener("resize", position);
    window.addEventListener("scroll", position, true);
    return () => {
      window.removeEventListener("resize", position);
      window.removeEventListener("scroll", position, true);
    };
  }, [open, align, direction]);

  useEffect(() => {
    if (!open) return;
    function outside(event: MouseEvent) {
      const target = event.target as Node;
      if (!ref.current?.contains(target) && !menuRef.current?.contains(target)) setOpen(false);
    }
    function key(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpen(false);
        triggerRef.current?.focus();
      }
      const items = Array.from(menuRef.current?.querySelectorAll<HTMLElement>("button:not(:disabled), a[href]") ?? []);
      if (items.length && ["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) {
        event.preventDefault();
        const index = items.indexOf(document.activeElement as HTMLElement);
        let next = 0;
        if (event.key === "ArrowDown") next = (index + 1) % items.length;
        if (event.key === "ArrowUp") next = (index - 1 + items.length) % items.length;
        if (event.key === "End") next = items.length - 1;
        items[next]?.focus();
      }
      if (event.key === "Tab") {
        setOpen(false);
        triggerRef.current?.focus();
      }
    }
    document.addEventListener("mousedown", outside);
    document.addEventListener("keydown", key);
    menuRef.current?.querySelector<HTMLElement>("button:not(:disabled), a")?.focus();
    return () => {
      document.removeEventListener("mousedown", outside);
      document.removeEventListener("keydown", key);
    };
  }, [open]);

  return (
    <div ref={ref} className="relative inline-flex">
      <button
        ref={triggerRef}
        type="button"
        aria-label={label}
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={() => setOpen((value) => !value)}
        className={triggerClassName ?? "btn btn-ghost btn-sm btn-icon"}
      >
        {trigger ?? <MoreHorizontal className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />}
      </button>
      {open ? createPortal(
        <div
          ref={menuRef}
          id={id}
          className="popover"
          style={{ position: "fixed", right: "auto", visibility: "hidden" }}
        >
          {children(() => setOpen(false))}
        </div>,
        document.body,
      ) : null}
    </div>
  );
}

export function Modal({
  open,
  onClose,
  title,
  description,
  children,
  size = "md",
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: ReactNode;
  size?: "md" | "lg";
}) {
  const titleId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);

  useEffect(() => {
    closeRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const panel = panelRef.current;
    const focusable = () =>
      Array.from(
        panel?.querySelectorAll<HTMLElement>(
          'button:not(:disabled), a[href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])',
        ) ?? [],
      );
    (focusable()[0] ?? panel)?.focus();

    function key(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.stopPropagation();
        closeRef.current();
      }
      if (event.key === "Tab") {
        const items = focusable();
        if (items.length === 0) {
          event.preventDefault();
          return;
        }
        const first = items[0];
        const last = items[items.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    }
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("keydown", key);
      document.body.style.overflow = overflow;
      previous?.focus();
    };
  }, [open]);

  if (!open || typeof document === "undefined") return null;

  return createPortal(
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-gray-950/40 p-4" onMouseDown={(event) => {
      if (event.target === event.currentTarget) onClose();
    }}>
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className={cx("flex max-h-[85vh] w-full flex-col overflow-hidden rounded-[10px] border border-line bg-surface shadow-[var(--shadow-pop)] outline-none", size === "lg" ? "max-w-3xl" : "max-w-xl")}
      >
        <div className="flex items-start justify-between gap-4 border-b border-line px-5 py-4">
          <div>
            <h2 id={titleId} className="section-title">{title}</h2>
            {description ? <p className="mt-0.5 text-[13px] text-muted">{description}</p> : null}
          </div>
          <Button variant="ghost" size="icon" onClick={onClose} aria-label="Close">
            <X className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
          </Button>
        </div>
        <div className="overflow-y-auto p-5">{children}</div>
      </div>
    </div>,
    document.body,
  );
}

export function ToastNotification({
  error,
  message,
  onDismissError,
  onDismissMessage,
}: {
  error?: string;
  message?: string;
  onDismissError: () => void;
  onDismissMessage: () => void;
}) {
  const dismissRef = useRef(onDismissMessage);
  useEffect(() => {
    dismissRef.current = onDismissMessage;
  }, [onDismissMessage]);

  useEffect(() => {
    if (!message) return;
    const timer = window.setTimeout(() => dismissRef.current(), 5000);
    return () => window.clearTimeout(timer);
  }, [message]);

  if (!error && !message) return null;

  return (
    <div className="pointer-events-none fixed bottom-4 right-4 z-[60] flex w-[calc(100%-32px)] max-w-sm flex-col gap-2">
      {error ? (
        <div role="alert" className="pointer-events-auto flex items-start gap-3 rounded-lg border border-red-200 bg-surface p-3 shadow-[var(--shadow-pop)]">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-danger" aria-hidden="true" />
          <p className="flex-1 text-sm">{error}</p>
          <button type="button" onClick={onDismissError} aria-label="Dismiss error" className="rounded text-muted hover:text-ink">
            <X className="h-4 w-4" />
          </button>
        </div>
      ) : null}
      {message ? (
        <div role="status" className="pointer-events-auto flex items-start gap-3 rounded-lg border border-line bg-surface p-3 shadow-[var(--shadow-pop)]">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-ok" aria-hidden="true" />
          <p className="flex-1 text-sm">{message}</p>
          <button type="button" onClick={onDismissMessage} aria-label="Dismiss notification" className="rounded text-muted hover:text-ink">
            <X className="h-4 w-4" />
          </button>
        </div>
      ) : null}
    </div>
  );
}

export function LoadingSkeleton({ label }: { label: string }) {
  return (
    <div className="min-h-screen lg:flex" role="status" aria-live="polite">
      <span className="sr-only">{label}</span>
      <div className="hidden w-[240px] shrink-0 border-r border-line bg-surface p-4 lg:block">
        <div className="skeleton mb-8 h-9 w-36" />
        <div className="space-y-3">
          {[0, 1, 2, 3, 4].map((item) => <div key={item} className="skeleton h-9" />)}
        </div>
      </div>
      <div className="min-w-0 flex-1">
        <div className="h-14 border-b border-line bg-surface" />
        <main className="app-main">
          <div className="skeleton h-10 w-56" />
          <div className="kpi-grid">
            {[0, 1, 2, 3, 4].map((item) => <div key={item} className="skeleton h-[104px]" />)}
          </div>
          <div className="skeleton h-80" />
        </main>
      </div>
    </div>
  );
}

export function initials(name: string) {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join("").toUpperCase() || "U";
}
