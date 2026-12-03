"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import {
  CalendarDays,
  BriefcaseBusiness,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Filter,
  Layers3,
  MessageSquareText,
  Save,
  Search,
  UsersRound,
  X,
} from "lucide-react";
import AccountSidebar from "../../components/AccountSidebar";
import AccountHeader from "./AccountHeader";
import useAccountSidebar from "./useAccountSidebar";
import useDashboardTheme from "../dashboard/useDashboardTheme";
import { refreshClientDataResources } from "../workforce/useLiveWorkforceResource";
import { useFeedback } from "@/components/FeedbackProvider";

const STATUS_OPTIONS = ["None", "Okay", "Shaky", "Terminated", "Resigned", "Account Removed"] as const;
type TrafficLightValue = (typeof STATUS_OPTIONS)[number];
const SUMMARY_STATUSES: TrafficLightValue[] = ["Okay", "Shaky", "Account Removed", "Terminated", "Resigned", "None"];
const PAGE_SIZE_OPTIONS = [10, 20, 50, 100] as const;

type TrafficStatusMenu = {
  employeeId: number;
  date: string;
  value: TrafficLightValue;
  remarks: string;
  top: number;
  left: number;
  width: number;
};

type TrafficFilterMenu = {
  kind: "status" | "position";
  top: number;
  left: number;
  width: number;
};

type TrafficLightEmployee = {
  id: number;
  employeeCode: string;
  employeeName: string;
  position: string;
  department: string;
  site: string;
  hireDate: string;
  status: string;
};

type TrafficLightEntry = {
  employee_id: number;
  assessment_date: string;
  value: TrafficLightValue;
  remarks: string;
};

type TrafficLightsResponse = {
  accountId: number;
  accountName: string;
  month: string;
  employees: TrafficLightEmployee[];
  entries: TrafficLightEntry[];
};

/** Returns the current month in the reporting timezone used by account workforce dates. */
function getManilaMonth() {
  const parts = new Intl.DateTimeFormat("en", {
    timeZone: "Asia/Manila",
    year: "numeric",
    month: "2-digit",
  }).formatToParts(new Date());
  const year = parts.find(({ type }) => type === "year")?.value ?? "2026";
  const month = parts.find(({ type }) => type === "month")?.value ?? "01";
  return `${year}-${month}`;
}

/** Returns today's date in the reporting timezone for future-week edit checks. */
function getManilaDate() {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Manila",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const value = (type: Intl.DateTimeFormatPartTypes) => parts.find((part) => part.type === type)?.value ?? "";
  return `${value("year")}-${value("month")}-${value("day")}`;
}

/** Returns Sunday for the current Manila calendar week, treating Monday as week start. */
function getManilaWeekEnd(today: string) {
  const date = new Date(`${today}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + ((7 - date.getUTCDay()) % 7));
  return date.toISOString().slice(0, 10);
}

/** Lists each Friday date for the selected UTC year-month. */
function getFridays(month: string) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) return [];
  const [year, monthNumber] = month.split("-").map(Number);
  const cursor = new Date(Date.UTC(year, monthNumber - 1, 1));
  const offset = (5 - cursor.getUTCDay() + 7) % 7;
  cursor.setUTCDate(1 + offset);
  const dates: string[] = [];
  while (cursor.getUTCMonth() === monthNumber - 1) {
    dates.push(cursor.toISOString().slice(0, 10));
    cursor.setUTCDate(cursor.getUTCDate() + 7);
  }
  return dates;
}

/** Moves the YYYY-MM value by one calendar month without local-time shifts. */
function shiftMonth(month: string, amount: number) {
  const [year, monthNumber] = month.split("-").map(Number);
  const shifted = new Date(Date.UTC(year, monthNumber - 1 + amount, 1));
  return shifted.toISOString().slice(0, 7);
}

/** Formats the month title without relying on the viewer's local timezone. */
function formatMonth(month: string) {
  const date = new Date(`${month}-01T00:00:00.000Z`);
  return new Intl.DateTimeFormat("en", { month: "long", year: "numeric", timeZone: "UTC" }).format(date);
}

/** Formats a Friday heading as a compact weekday and date label. */
function formatFriday(date: string) {
  return new Intl.DateTimeFormat("en", {
    weekday: "short",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${date}T00:00:00.000Z`));
}

/** Builds a stable per-employee, per-Friday lookup key. */
function entryKey(employeeId: number, date: string) {
  return `${employeeId}:${date}`;
}

/** Maps the selected status to its token-backed traffic-light treatment. */
function getStatusClass(value: TrafficLightValue) {
  const classNames: Record<TrafficLightValue, string> = {
    None: "traffic-value-none",
    Okay: "traffic-value-okay",
    Shaky: "traffic-value-shaky",
    Terminated: "traffic-value-terminated",
    Resigned: "traffic-value-resigned",
    "Account Removed": "traffic-value-account-removed",
  };
  return classNames[value];
}

/** Displays weekly employee status and keeps edits as drafts until explicitly saved. */
export default function TrafficLightsPage({ accountCode }: { accountCode: string }) {
  const darkMode = useDashboardTheme();
  const sidebar = useAccountSidebar();
  const notify = useFeedback();
  const [month, setMonth] = useState(getManilaMonth);
  const [data, setData] = useState<TrafficLightsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [savingKey, setSavingKey] = useState<string | null>(null);
  const [draftEntries, setDraftEntries] = useState<TrafficLightEntry[]>([]);
  const [statusMenu, setStatusMenu] = useState<TrafficStatusMenu | null>(null);
  const [filterMenu, setFilterMenu] = useState<TrafficFilterMenu | null>(null);
  const [blockedFutureKey, setBlockedFutureKey] = useState<string | null>(null);
  const [remarksKey, setRemarksKey] = useState<string | null>(null);
  const [remarksDraft, setRemarksDraft] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"All" | TrafficLightValue>("All");
  const [positionFilter, setPositionFilter] = useState("All");
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState("10");
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkDate, setBulkDate] = useState("");
  const [bulkValue, setBulkValue] = useState<TrafficLightValue>("Okay");
  const fridays = useMemo(() => getFridays(month), [month]);
  const entriesByKey = useMemo(() => {
    const entries = new Map<string, TrafficLightEntry>();
    for (const entry of data?.entries ?? []) entries.set(entryKey(entry.employee_id, entry.assessment_date), entry);
    for (const entry of draftEntries) entries.set(entryKey(entry.employee_id, entry.assessment_date), entry);
    return entries;
  }, [data, draftEntries]);
  const latestStatuses = useMemo(() => {
    const statuses = new Map<number, TrafficLightValue>();
    for (const employee of data?.employees ?? []) {
      const latestEntry = [...fridays].reverse()
        .map((date) => entriesByKey.get(entryKey(employee.id, date)))
        .find((entry) => entry !== undefined);
      statuses.set(employee.id, latestEntry?.value ?? "None");
    }
    return statuses;
  }, [data, entriesByKey, fridays]);
  const statusCounts = useMemo(() => {
    const counts = new Map<TrafficLightValue, number>(STATUS_OPTIONS.map((status) => [status, 0]));
    for (const status of latestStatuses.values()) counts.set(status, (counts.get(status) ?? 0) + 1);
    return counts;
  }, [latestStatuses]);
  const positionOptions = useMemo(() => {
    const positions = new Map<string, string>();
    for (const employee of data?.employees ?? []) {
      const position = employee.position.trim() || "Unassigned";
      const normalizedPosition = position.toLocaleLowerCase();
      if (!positions.has(normalizedPosition)) positions.set(normalizedPosition, position);
    }
    return [...positions.values()].sort((left, right) => left.localeCompare(right));
  }, [data]);
  const visibleEmployees = useMemo(() => (data?.employees ?? []).filter((employee) => {
    const query = searchQuery.trim().toLowerCase();
    const matchesQuery = !query || `${employee.employeeName} ${employee.employeeCode} ${employee.position}`.toLowerCase().includes(query);
    const matchesStatus = statusFilter === "All" || latestStatuses.get(employee.id) === statusFilter;
    const employeePosition = employee.position.trim() || "Unassigned";
    const matchesPosition = positionFilter === "All" || employeePosition.toLocaleLowerCase() === positionFilter.toLocaleLowerCase();
    return matchesQuery && matchesStatus && matchesPosition;
  }), [data, latestStatuses, positionFilter, searchQuery, statusFilter]);
  const pageLimit = pageSize === "all" ? visibleEmployees.length : Number(pageSize);
  const pageCount = Math.max(1, Math.ceil(visibleEmployees.length / Math.max(pageLimit, 1)));
  const safeCurrentPage = Math.min(currentPage, pageCount);
  const pagedEmployees = pageSize === "all"
    ? visibleEmployees
    : visibleEmployees.slice((safeCurrentPage - 1) * pageLimit, safeCurrentPage * pageLimit);
  const firstVisibleEmployee = visibleEmployees.length === 0 ? 0 : (safeCurrentPage - 1) * pageLimit + 1;
  const lastVisibleEmployee = Math.min(safeCurrentPage * pageLimit, visibleEmployees.length);
  const today = getManilaDate();
  const currentWeekEnd = getManilaWeekEnd(today);
  const isFutureWeek = (date: string) => date > today && date > currentWeekEnd;
  const effectiveBulkDate = fridays.includes(bulkDate) && !isFutureWeek(bulkDate)
    ? bulkDate
    : fridays.find((date) => !isFutureWeek(date)) ?? "";

  /** Clears the temporary future-week warning five seconds after it appears. */
  useEffect(() => {
    if (!blockedFutureKey) return;
    const timeoutId = window.setTimeout(() => setBlockedFutureKey(null), 5000);
    return () => window.clearTimeout(timeoutId);
  }, [blockedFutureKey]);

  /** Fetches the authorized account roster and saved Friday assessments for the chosen month. */
  const loadMonth = useCallback(async (signal?: AbortSignal) => {
    try {
      const response = await fetch(
        `/api/accounts/${encodeURIComponent(accountCode)}/traffic-lights?month=${encodeURIComponent(month)}`,
        { cache: "no-store", signal },
      );
      const result = await response.json() as TrafficLightsResponse & { error?: string };
      if (!response.ok) throw new Error(result.error || "Could not load Traffic Lights.");
      setData(result);
    } catch (error) {
      if (signal?.aborted) return;
      setLoadError(error instanceof Error ? error.message : "Could not load Traffic Lights.");
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [accountCode, month]);

  useEffect(() => {
    const controller = new AbortController();
    const requestTimer = window.setTimeout(() => void loadMonth(controller.signal), 0);
    return () => {
      window.clearTimeout(requestTimer);
      controller.abort();
    };
  }, [loadMonth]);

  /** Returns the current draft first, followed by the saved value, for an employee and Friday. */
  function findEntry(employeeId: number, date: string): TrafficLightEntry | undefined {
    return entriesByKey.get(entryKey(employeeId, date));
  }

  /** Stages edits locally and removes a draft when it matches the last saved database value. */
  function stageEntries(updates: TrafficLightEntry[]) {
    if (updates.some((entry) => isFutureWeek(entry.assessment_date))) return;
    setDraftEntries((current) => {
      const next = new Map(current.map((entry) => [entryKey(entry.employee_id, entry.assessment_date), entry]));
      for (const update of updates) {
        const key = entryKey(update.employee_id, update.assessment_date);
        const saved = data?.entries.find((entry) => entryKey(entry.employee_id, entry.assessment_date) === key);
        if (update.value === (saved?.value ?? "None") && update.remarks === (saved?.remarks ?? "")) next.delete(key);
        else next.set(key, update);
      }
      return [...next.values()];
    });
  }

  /** Uploads all staged employee and Friday changes through the authorized batch endpoint. */
  async function saveChanges() {
    if (draftEntries.length === 0 || savingKey === "drafts") return;
    setSavingKey("drafts");
    try {
      const response = await fetch(`/api/accounts/${encodeURIComponent(accountCode)}/traffic-lights`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ entries: draftEntries }),
      });
      const result = await response.json() as { entries?: TrafficLightEntry[]; error?: string };
      if (!response.ok || !result.entries) throw new Error(result.error || "Could not save Traffic Lights changes.");
      const savedKeys = new Set(result.entries.map((entry) => entryKey(entry.employee_id, entry.assessment_date)));
      setData((current) => current ? {
        ...current,
        entries: [
          ...current.entries.filter((entry) => !savedKeys.has(entryKey(entry.employee_id, entry.assessment_date))),
          ...result.entries!,
        ],
      } : current);
      setDraftEntries((current) => current.filter((entry) => !savedKeys.has(entryKey(entry.employee_id, entry.assessment_date))));
      refreshClientDataResources(["/api/dashboard/traffic-lights"]);
      notify({ type: "success", title: "Traffic Lights saved", message: `${result.entries.length} employee status ${result.entries.length === 1 ? "change was" : "changes were"} saved.` });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Could not save Traffic Lights changes.";
      notify({ type: "error", title: "Could not save Traffic Lights", message });
    } finally {
      setSavingKey(null);
    }
  }

  /** Stages one selected status for all currently visible employees on a single Friday. */
  function applyBulkUpdate() {
    if (!effectiveBulkDate || isFutureWeek(effectiveBulkDate) || visibleEmployees.length === 0) return;
    stageEntries(visibleEmployees.map((employee) => {
      const existing = findEntry(employee.id, effectiveBulkDate);
      return {
        employee_id: employee.id,
        assessment_date: effectiveBulkDate,
        value: bulkValue,
        remarks: existing?.remarks ?? "",
      };
    }));
    setBulkOpen(false);
  }

  /** Opens the remarks editor with the current saved note for one employee and Friday. */
  function openRemarks(employeeId: number, date: string) {
    if (isFutureWeek(date)) {
      setBlockedFutureKey(entryKey(employeeId, date));
      setRemarksKey(null);
      return;
    }
    const key = entryKey(employeeId, date);
    setBlockedFutureKey(null);
    setRemarksKey(key);
    setRemarksDraft(findEntry(employeeId, date)?.remarks ?? "");
  }

  /** Updates the month and immediately switches the table into its loading state. */
  function changeMonth(nextMonth: string) {
    setLoading(true);
    setLoadError("");
    setRemarksKey(null);
    setStatusMenu(null);
    setFilterMenu(null);
    setCurrentPage(1);
    setMonth(nextMonth);
  }

  /** Opens a viewport-level status menu so its options stay visible outside the scrolling table. */
  function openStatusMenu(
    event: React.MouseEvent<HTMLButtonElement>,
    employeeId: number,
    date: string,
    value: TrafficLightValue,
    remarks: string,
  ) {
    setFilterMenu(null);
    if (isFutureWeek(date)) {
      setBlockedFutureKey(entryKey(employeeId, date));
      setStatusMenu(null);
      return;
    }
    setBlockedFutureKey(null);
    const bounds = event.currentTarget.getBoundingClientRect();
    const menuHeight = Math.min(6 * 38 + 12, window.innerHeight - 16);
    const width = Math.min(Math.max(bounds.width, 190), window.innerWidth - 16);
    const left = Math.min(Math.max(8, bounds.left), window.innerWidth - width - 8);
    const top = bounds.bottom + menuHeight + 4 <= window.innerHeight - 8
      ? bounds.bottom + 4
      : Math.max(8, bounds.top - menuHeight - 4);
    setStatusMenu({ employeeId, date, value, remarks, top, left, width });
  }

  /** Opens one of the custom toolbar filters, matching the table status picker styling. */
  function openFilterMenu(event: React.MouseEvent<HTMLButtonElement>, kind: TrafficFilterMenu["kind"]) {
    setStatusMenu(null);
    const bounds = event.currentTarget.getBoundingClientRect();
    const optionCount = kind === "status" ? STATUS_OPTIONS.length + 1 : positionOptions.length + 1;
    const menuHeight = Math.min(optionCount * 38 + 12, 252, window.innerHeight - 16);
    const minimumWidth = kind === "position" ? 270 : 180;
    const width = Math.min(Math.max(bounds.width, minimumWidth), window.innerWidth - 16);
    const left = Math.min(Math.max(8, bounds.left), window.innerWidth - width - 8);
    const top = bounds.bottom + menuHeight + 4 <= window.innerHeight - 8
      ? bounds.bottom + 4
      : Math.max(8, bounds.top - menuHeight - 4);
    setFilterMenu({ kind, top, left, width });
  }

  const monthName = formatMonth(month);

  return (
    <main
      data-account-theme={darkMode ? "dark" : "light"}
      data-sidebar-collapsed={sidebar.collapsed}
      data-sidebar-open={sidebar.mobileOpen}
      className={`account-screen min-h-screen ${darkMode ? "bg-[var(--color-night)] text-[var(--color-ink-dark)]" : "bg-[var(--color-paper)] text-[var(--color-ink)]"}`}
    >
      <AccountSidebar
        darkMode={darkMode}
        collapsed={sidebar.collapsed}
        mobileOpen={sidebar.mobileOpen}
        onClose={sidebar.closeMobile}
      />
      <div className="lg:pl-[220px]">
        <div className="px-4 pt-2 sm:px-7">
          <AccountHeader initialDarkMode={darkMode} onMenuClick={sidebar.toggle} menuExpanded={sidebar.expanded} />
        </div>
        <section className="account-content traffic-lights-content space-y-3 px-4 pt-[76px] pb-24 sm:px-7 lg:pb-8" aria-busy={loading}>
          <div className="traffic-lights-page w-full space-y-3">
            <div className="traffic-page-heading">
              <div className="flex min-w-0 items-center gap-3">
                <span className="traffic-signal-mark" aria-hidden="true">
                  <i className="traffic-signal-red" /><i className="traffic-signal-amber" /><i className="traffic-signal-green" />
                </span>
                <div className="min-w-0">
                  <h1 className="text-[25px] font-bold leading-tight tracking-tight sm:text-[29px]">Traffic Lights</h1>
                  <p className="traffic-lights-muted text-xs sm:text-sm">Weekly employee check-ins for {data?.accountName ?? accountCode}.</p>
                </div>
              </div>
              <div className="traffic-month-control">
                <button type="button" onClick={() => changeMonth(shiftMonth(month, -1))} aria-label="Previous month" className="traffic-icon-button">
                  <ChevronLeft size={17} />
                </button>
                <label className="relative flex h-10 items-center justify-center gap-2 px-3 text-xs font-semibold" htmlFor="traffic-light-month">
                  <span>{monthName}</span><CalendarDays size={14} />
                  <input id="traffic-light-month" type="month" value={month} onChange={(event) => changeMonth(event.target.value)} className="traffic-month-picker" aria-label="Choose month" />
                </label>
                <button type="button" onClick={() => changeMonth(shiftMonth(month, 1))} aria-label="Next month" className="traffic-icon-button">
                  <ChevronRight size={17} />
                </button>
              </div>
            </div>

            <div className="traffic-summary-grid" aria-label="Employee status summary">
              <article className="traffic-summary-card traffic-total-card">
                <UsersRound aria-hidden="true" className="traffic-total-icon" size={22} />
                <div className="traffic-summary-copy"><strong>{data?.employees.length ?? "—"}</strong><span>Employees</span></div>
                <UsersRound aria-hidden="true" className="traffic-total-watermark" size={38} />
              </article>
              {SUMMARY_STATUSES.map((status) => (
                <article key={status} className={`traffic-summary-card traffic-summary-${getStatusClass(status).replace("traffic-value-", "")}`}>
                  <i className={`traffic-status-dot ${getStatusClass(status)}`} aria-hidden="true" />
                  <div className="traffic-summary-copy"><strong>{data ? statusCounts.get(status) ?? 0 : "—"}</strong><span>{status}</span></div>
                </article>
              ))}
            </div>

            <div className="traffic-toolbar">
              <label className="traffic-search">
                <Search aria-hidden="true" size={16} />
                <input value={searchQuery} onChange={(event) => { setSearchQuery(event.target.value); setCurrentPage(1); }} placeholder="Search employee (name, ID, position)…" aria-label="Search employees by name, ID, or position" />
              </label>
              <div className="traffic-status-filter-control">
                <button type="button" className="traffic-filter-trigger" aria-label="Filter employees by latest status" aria-haspopup="listbox" aria-expanded={filterMenu?.kind === "status"} onClick={(event) => openFilterMenu(event, "status")}>
                  <Filter aria-hidden="true" size={14} />
                  <span>{statusFilter === "All" ? "Status" : statusFilter}</span>
                  <ChevronDown aria-hidden="true" size={14} />
                </button>
              </div>
              <div className="traffic-status-filter-control traffic-position-filter-control">
                <button type="button" className="traffic-filter-trigger" aria-label="Filter employees by position" aria-haspopup="listbox" aria-expanded={filterMenu?.kind === "position"} onClick={(event) => openFilterMenu(event, "position")}>
                  <BriefcaseBusiness aria-hidden="true" size={14} />
                  <span>{positionFilter === "All" ? "Position" : positionFilter}</span>
                  <ChevronDown aria-hidden="true" size={14} />
                </button>
              </div>
              <button type="button" className="traffic-primary-button" onClick={() => setBulkOpen(true)} disabled={!visibleEmployees.length || !fridays.length}>
                <Layers3 size={15} /> Bulk update
              </button>
            </div>

            {loadError && <p role="alert" className="traffic-error-banner">{loadError}</p>}

            <div className="traffic-table-panel">
              <div className="traffic-table-heading">
                <div className="traffic-table-heading-copy"><h2>{monthName} employee statuses</h2><p>{loading ? "Loading account employees…" : `${data?.employees.length ?? 0} employees · ${fridays.length} Fridays`}</p></div>
                {searchQuery || statusFilter !== "All" || positionFilter !== "All" ? <span className="traffic-filtered-count">Showing {visibleEmployees.length} of {data?.employees.length ?? 0}</span> : null}
              </div>
              {loading && data?.month !== month ? (
                <div className="traffic-table-empty">Loading employees and Friday entries…</div>
              ) : data?.month === month && data.employees.length ? (
                <>
                <div className="traffic-table-scroll">
                  <table className="traffic-table">
                    <thead>
                      <tr>
                        <th scope="col" className="traffic-row-number-head">#</th>
                        <th scope="col" className="traffic-employee-head">Employee</th>
                        {fridays.map((date) => <th key={date} scope="col"><span>{formatFriday(date)}</span><small>{date}{isFutureWeek(date) ? " · Future week" : ""}</small></th>)}
                      </tr>
                    </thead>
                    <tbody>
                      {pagedEmployees.map((employee, rowIndex) => (
                        <tr key={employee.id}>
                          <td className="traffic-row-number-cell">{(safeCurrentPage - 1) * pageLimit + rowIndex + 1}</td>
                          <th scope="row" className="traffic-employee-cell">
                            <span className="traffic-employee-name" title={employee.employeeName}>{employee.employeeName}</span>
                            <small>{employee.employeeCode}{employee.position ? ` · ${employee.position}` : ""}</small>
                          </th>
                          {fridays.map((date) => {
                            const entry = findEntry(employee.id, date);
                            const key = entryKey(employee.id, date);
                            const value = entry?.value ?? "None";
                            const isSaving = savingKey === key || savingKey === "bulk" || savingKey === "drafts";
                            const isEditingRemarks = remarksKey === key;
                            return (
                              <td key={date}>
                                <div className="traffic-cell-content">
                                  <div className={`traffic-select-wrap ${getStatusClass(value)} ${blockedFutureKey === key ? "is-future-blocked" : ""}`}>
                                    <button
                                      type="button"
                                      className="traffic-select-trigger"
                                      aria-label={`${employee.employeeName} status for ${formatFriday(date)}: ${value}${isFutureWeek(date) ? ". This future week cannot be edited yet." : ""}`}
                                      aria-haspopup="listbox"
                                      aria-expanded={statusMenu?.employeeId === employee.id && statusMenu.date === date}
                                      aria-disabled={isFutureWeek(date)}
                                      disabled={isSaving}
                                      onClick={(event) => openStatusMenu(event, employee.id, date, value, entry?.remarks ?? "")}
                                    >
                                      <i className={`traffic-status-dot ${getStatusClass(value)}`} aria-hidden="true" />
                                      <span>{value}</span>
                                      <ChevronDown aria-hidden="true" size={14} />
                                    </button>
                                  </div>
                                  {blockedFutureKey === key && <span className="traffic-future-notice" role="status">This is outside the current week. Editing opens next week.</span>}
                                  {isEditingRemarks ? (
                                    <div className="traffic-remark-editor">
                                      <textarea aria-label={`Remarks for ${employee.employeeName} on ${formatFriday(date)}`} value={remarksDraft} maxLength={2000} rows={2} onChange={(event) => setRemarksDraft(event.target.value)} placeholder="Add a remark…" />
                                      <div><span>{remarksDraft.length}/2000</span><button type="button" onClick={() => setRemarksKey(null)}>Cancel</button><button type="button" disabled={isSaving} onClick={() => { stageEntries([{ employee_id: employee.id, assessment_date: date, value, remarks: remarksDraft }]); setRemarksKey(null); }}>Save</button></div>
                                    </div>
                                  ) : (
                                    <button type="button" disabled={savingKey === "drafts"} className={`traffic-remark-button ${entry?.remarks ? "traffic-remark-saved" : ""}`} onClick={() => openRemarks(employee.id, date)}>
                                      <MessageSquareText size={11} />{entry?.remarks ? "Edit remark" : "Add remark"}
                                    </button>
                                  )}
                                </div>
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {visibleEmployees.length === 0 ? (
                  <div className="traffic-table-empty">No employees match this search or status filter.</div>
                ) : (
                  <nav className="traffic-pagination" aria-label="Employee table pages">
                    <div className="traffic-pagination-summary">
                      <label htmlFor="traffic-page-size">Show</label>
                      <select id="traffic-page-size" value={pageSize} onChange={(event) => { setPageSize(event.target.value); setCurrentPage(1); }} aria-label="Employees per page">
                        {PAGE_SIZE_OPTIONS.map((option) => <option key={option} value={option}>{option}</option>)}
                        <option value="all">All</option>
                      </select>
                      <span>per page</span>
                      <span className="traffic-pagination-count">Showing <strong>{firstVisibleEmployee}–{lastVisibleEmployee}</strong> of <strong>{visibleEmployees.length}</strong> employees</span>
                    </div>
                    <div className="traffic-pagination-controls">
                      <button type="button" aria-label="Previous page" disabled={safeCurrentPage === 1} onClick={() => setCurrentPage((page) => Math.max(1, page - 1))}>
                        <ChevronLeft size={15} /> Previous
                      </button>
                      <span>Page {safeCurrentPage} of {pageCount}</span>
                      <button type="button" aria-label="Next page" disabled={safeCurrentPage >= pageCount} onClick={() => setCurrentPage((page) => Math.min(pageCount, page + 1))}>
                        Next <ChevronRight size={15} />
                      </button>
                    </div>
                  </nav>
                )}
                </>
              ) : data?.month === month ? (
                <div className="traffic-table-empty">No employees are currently assigned to this account.</div>
              ) : !loadError ? (
                <div className="traffic-table-empty">Loading employees and Friday entries…</div>
              ) : null}
            </div>
          </div>
        </section>
      </div>

      {bulkOpen && (
        <div className="traffic-modal-scrim" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setBulkOpen(false); }}>
          <section className="traffic-bulk-dialog" role="dialog" aria-modal="true" aria-labelledby="traffic-bulk-title">
            <div className="traffic-dialog-heading"><div><h2 id="traffic-bulk-title">Bulk update</h2><p>Apply a status to {visibleEmployees.length} visible employees.</p></div><button type="button" aria-label="Close bulk update" onClick={() => setBulkOpen(false)}><X size={18} /></button></div>
            <label>Friday<select value={effectiveBulkDate} onChange={(event) => setBulkDate(event.target.value)}>{fridays.map((date) => <option key={date} value={date} disabled={isFutureWeek(date)}>{formatFriday(date)} — {date}{isFutureWeek(date) ? " (future week)" : ""}</option>)}</select></label>
            <label>Status<select value={bulkValue} onChange={(event) => setBulkValue(event.target.value as TrafficLightValue)}>{STATUS_OPTIONS.map((status) => <option key={status} value={status}>{status}</option>)}</select></label>
            <p className="traffic-bulk-note">Existing remarks will be kept.</p>
            <div className="traffic-dialog-actions"><button type="button" className="traffic-secondary-button" onClick={() => setBulkOpen(false)}>Cancel</button><button type="button" className="traffic-primary-button" disabled={!effectiveBulkDate || savingKey === "drafts"} onClick={applyBulkUpdate}>Stage updates</button></div>
          </section>
        </div>
      )}
      {draftEntries.length > 0 && (
        <button type="button" className="traffic-save-changes" onClick={() => void saveChanges()} disabled={savingKey === "drafts"}>
          <Save size={17} aria-hidden="true" />
          <span>{savingKey === "drafts" ? "Saving changes…" : "Save Changes"}</span>
          {savingKey !== "drafts" && <span className="traffic-save-changes-count">{draftEntries.length}</span>}
        </button>
      )}
      {statusMenu && typeof document !== "undefined" && createPortal(
        <div className="traffic-status-menu-layer" onMouseDown={(event) => { if (event.target === event.currentTarget) setStatusMenu(null); }} onKeyDown={(event) => { if (event.key === "Escape") setStatusMenu(null); }}>
          <div
            className="traffic-status-menu"
            role="listbox"
            aria-label="Choose employee status"
            style={{ top: statusMenu.top, left: statusMenu.left, width: statusMenu.width }}
          >
            {STATUS_OPTIONS.map((option) => (
              <button
                key={option}
                type="button"
                role="option"
                aria-selected={statusMenu.value === option}
                className={`traffic-status-menu-option ${statusMenu.value === option ? "is-selected" : ""}`}
                onClick={() => {
                  stageEntries([{
                    employee_id: statusMenu.employeeId,
                    assessment_date: statusMenu.date,
                    value: option,
                    remarks: statusMenu.remarks,
                  }]);
                  setStatusMenu(null);
                }}
              >
                <i className={`traffic-status-dot ${getStatusClass(option)}`} aria-hidden="true" />
                <span>{option}</span>
              </button>
            ))}
          </div>
        </div>,
        document.body,
      )}
      {filterMenu && typeof document !== "undefined" && createPortal(
        <div className="traffic-status-menu-layer" onMouseDown={(event) => { if (event.target === event.currentTarget) setFilterMenu(null); }} onKeyDown={(event) => { if (event.key === "Escape") setFilterMenu(null); }}>
          <div
            className="traffic-status-menu"
            role="listbox"
            aria-label={filterMenu.kind === "status" ? "Filter employees by status" : "Filter employees by position"}
            style={{ top: filterMenu.top, left: filterMenu.left, width: filterMenu.width }}
          >
            {filterMenu.kind === "status" ? (
              ["All", ...STATUS_OPTIONS].map((option) => {
                const selected = statusFilter === option;
                return (
                  <button
                    key={option}
                    type="button"
                    role="option"
                    aria-selected={selected}
                    className={`traffic-status-menu-option ${selected ? "is-selected" : ""}`}
                    onClick={() => {
                      setStatusFilter(option as "All" | TrafficLightValue);
                      setCurrentPage(1);
                      setFilterMenu(null);
                    }}
                  >
                    {option === "All"
                      ? <Filter className="traffic-filter-option-icon" size={15} aria-hidden="true" />
                      : <i className={`traffic-status-dot ${getStatusClass(option as TrafficLightValue)}`} aria-hidden="true" />}
                    <span>{option === "All" ? "Status" : option}</span>
                  </button>
                );
              })
            ) : (
              ["All", ...positionOptions].map((option) => {
                const selected = positionFilter === option;
                return (
                  <button
                    key={option}
                    type="button"
                    role="option"
                    aria-selected={selected}
                    className={`traffic-status-menu-option ${selected ? "is-selected" : ""}`}
                    onClick={() => {
                      setPositionFilter(option);
                      setCurrentPage(1);
                      setFilterMenu(null);
                    }}
                  >
                    <BriefcaseBusiness className="traffic-filter-option-icon" size={15} aria-hidden="true" />
                    <span>{option === "All" ? "Position" : option}</span>
                  </button>
                );
              })
            )}
          </div>
        </div>,
        document.body,
      )}
    </main>
  );
}
