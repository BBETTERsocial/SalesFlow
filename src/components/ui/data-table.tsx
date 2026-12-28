"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronLeft, ChevronRight } from "lucide-react";
import { Button, EmptyState, FilterBar, SearchInput, Select, cx } from "@/components/ui/primitives";

export type Column<T> = {
  id: string;
  header: string;
  cell: (row: T) => ReactNode;
  sortValue?: (row: T) => string | number | null | undefined;
  align?: "left" | "right";
  className?: string;
  hint?: string;
};

export type TableFilter<T> = {
  id: string;
  label: string;
  value: (row: T) => string;
};

export function DataTable<T>({
  rows,
  columns,
  rowKey,
  searchText,
  searchPlaceholder = "Search records",
  filters = [],
  toolbar,
  emptyTitle = "No records",
  emptyDescription,
  pageSize: initialPageSize = 10,
  serverPagination = false,
  footer,
  title,
  compact = false,
}: {
  compact?: boolean;
  rows: T[];
  columns: Column<T>[];
  rowKey: (row: T, index: number) => string | number;
  searchText?: (row: T) => (string | null | undefined)[];
  searchPlaceholder?: string;
  filters?: TableFilter<T>[];
  toolbar?: ReactNode;
  emptyTitle?: string;
  emptyDescription?: string;
  pageSize?: number;
  serverPagination?: boolean;
  footer?: ReactNode;
  title?: ReactNode;
}) {
  const [search, setSearch] = useState("");
  const [filterValues, setFilterValues] = useState<Record<string, string>>({});
  const [sort, setSort] = useState<{ id: string; direction: "asc" | "desc" } | null>(null);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(initialPageSize);
  const tableRef = useRef<HTMLElement>(null);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key !== "/" || event.ctrlKey || event.metaKey || event.altKey) return;
      const target = event.target;
      if (target instanceof Element && target.closest("input, textarea, select, [contenteditable='true']")) return;
      if (document.querySelector('[role="dialog"]')) return;
      const input = tableRef.current?.querySelector<HTMLInputElement>('input[type="search"]');
      if (input) {
        event.preventDefault();
        input.focus();
      }
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    const result = rows.filter((row) => {
      if (query && searchText && !searchText(row).some((value) => value?.toLowerCase().includes(query))) return false;
      return filters.every((filter) => !filterValues[filter.id] || filter.value(row) === filterValues[filter.id]);
    });
    if (!sort) return result;
    const column = columns.find((item) => item.id === sort.id);
    if (!column?.sortValue) return result;
    const getValue = column.sortValue;
    return [...result].sort((a, b) => {
      const av = getValue(a);
      const bv = getValue(b);
      if (av == null || av === "") return bv == null || bv === "" ? 0 : 1;
      if (bv == null || bv === "") return -1;
      const comparison =
        typeof av === "number" && typeof bv === "number"
          ? av - bv
          : String(av).localeCompare(String(bv), undefined, { numeric: true, sensitivity: "base" });
      return sort.direction === "asc" ? comparison : -comparison;
    });
  }, [rows, search, searchText, filters, filterValues, sort, columns]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const currentPage = Math.min(page, totalPages);
  const visible = serverPagination ? filtered : filtered.slice((currentPage - 1) * pageSize, currentPage * pageSize);
  const hasFilters = Boolean(search || Object.values(filterValues).some(Boolean));

  function toggleSort(id: string) {
    setSort((current) => {
      if (!current || current.id !== id) return { id, direction: "asc" };
      if (current.direction === "asc") return { id, direction: "desc" };
      return null;
    });
    setPage(1);
  }

  function clearFilters() {
    setSearch("");
    setFilterValues({});
    setPage(1);
  }

  return (
    <section ref={tableRef} className="card">
      {title}
      {searchText || toolbar || filters.length > 0 ? (
        <FilterBar>
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            {toolbar}
            {searchText ? (
              <SearchInput
                value={search}
                onChange={(value) => {
                  setSearch(value);
                  setPage(1);
                }}
                placeholder={searchPlaceholder}
              />
            ) : null}
          </div>
          {filters.length > 0 || hasFilters ? (
            <div className="flex flex-wrap items-center gap-2">
              {filters.map((filter) => {
                const options = Array.from(new Set(rows.map(filter.value).filter(Boolean))).sort((a, b) => a.localeCompare(b));
                const selected = filterValues[filter.id] ?? "";
                if (selected && !options.includes(selected)) options.push(selected);
                return (
                  <Select
                    key={filter.id}
                    aria-label={`Filter by ${filter.label.toLowerCase()}`}
                    className={cx("!w-auto", selected && "!border-brand !bg-brand-soft !text-brand-dark")}
                    value={selected}
                    onChange={(event) => {
                      setFilterValues((current) => ({ ...current, [filter.id]: event.target.value }));
                      setPage(1);
                    }}
                  >
                    <option value="">All {filter.label.toLowerCase()}</option>
                    {options.map((option) => <option key={option} value={option}>{option}</option>)}
                  </Select>
                );
              })}
              {hasFilters ? <Button variant="ghost" size="sm" onClick={clearFilters}>Clear filters</Button> : null}
            </div>
          ) : null}
        </FilterBar>
      ) : null}

      {visible.length === 0 ? (
        <EmptyState
          title={hasFilters ? "No matching records" : emptyTitle}
          description={hasFilters ? "Try a different search or clear the filters." : emptyDescription}
          action={hasFilters ? <Button onClick={clearFilters}>Clear filters</Button> : undefined}
        />
      ) : (
        <div className="table-scroll">
          <table className={cx("data-table", compact && "compact")}>
            <thead>
              <tr>
                {columns.map((column) => {
                  const active = sort?.id === column.id;
                  return (
                    <th
                      key={column.id}
                      scope="col"
                      className={cx(column.align === "right" && "align-right", column.className)}
                      aria-sort={active ? (sort.direction === "asc" ? "ascending" : "descending") : undefined}
                    >
                      {!column.header && column.id === "actions" ? <span className="sr-only">Actions</span> : null}
                      {column.sortValue ? (
                        <button
                          type="button"
                          onClick={() => toggleSort(column.id)}
                          className={cx("inline-flex items-center gap-1 rounded font-[inherit] hover:text-ink", column.align === "right" && "flex-row-reverse", active && "text-ink")}
                        >
                          {column.header}
                          {active ? (
                            sort.direction === "asc" ? <ArrowUp className="h-3 w-3" aria-hidden="true" /> : <ArrowDown className="h-3 w-3" aria-hidden="true" />
                          ) : (
                            <ArrowUpDown className="sort-icon h-3 w-3 shrink-0" aria-hidden="true" />
                          )}
                        </button>
                      ) : (
                        column.header
                      )}
                      {column.hint ? <span className="mt-0.5 block text-[11px] font-normal text-muted">{column.hint}</span> : null}
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {visible.map((row, index) => (
                <tr key={rowKey(row, index)}>
                  {columns.map((column) => (
                    <td key={column.id} className={cx(column.align === "right" && "align-right", column.className)}>
                      {column.cell(row)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {footer ?? (
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-4 py-3 text-xs text-muted">
          <p className="tabular-nums">
            {filtered.length === 0
              ? "0 records"
              : `${(currentPage - 1) * pageSize + 1}–${Math.min(currentPage * pageSize, filtered.length)} of ${filtered.length} ${filtered.length === 1 ? "record" : "records"}`}
          </p>
          {filtered.length > 0 ? <div className="flex items-center gap-2">
            {filtered.length > 10 || pageSize !== 10 ? <label className="hidden items-center gap-2 sm:flex">
              Rows per page
              <Select
                className="!min-h-8 !w-auto !py-1"
                value={pageSize}
                onChange={(event) => {
                  setPageSize(Number(event.target.value));
                  setPage(1);
                }}
              >
                {[10, 20, 50].map((size) => <option key={size} value={size}>{size}</option>)}
              </Select>
            </label> : null}
            <Button size="icon" className="!h-8 !min-h-8 !w-8" aria-label="Previous page" disabled={currentPage <= 1} onClick={() => setPage(currentPage - 1)}>
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <span className="tabular-nums">{currentPage} / {totalPages}</span>
            <Button size="icon" className="!h-8 !min-h-8 !w-8" aria-label="Next page" disabled={currentPage >= totalPages} onClick={() => setPage(currentPage + 1)}>
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div> : null}
        </div>
      )}
    </section>
  );
}
