"use client";

import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  AlertTriangle, BatteryWarning, CheckCircle2, MessageSquarePlus, RotateCcw, Search, X, XCircle,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { Pagination } from "@/components/ui/Pagination";
import { StatCard, StatGrid } from "@/components/ui/stat-card";
import { CopyButton } from "@/components/ui/CopyButton";
import { AuditTrailPanel, TrailLinkButton, TrailToggle, trailPanelId, trailRowClick } from "@/components/ui/audit-trail";
import { ClearFiltersButton } from "@/components/ui/ClearFiltersButton";
import { FilterChip, FilterChips } from "@/components/ui/FilterChip";
import { DateRangeFilter, rangeLabel, type DayRange } from "@/components/swap-transactions/DateRangeFilter";
import { toast } from "@/store/toast";
import { useAuthStore } from "@/store/auth";
import { useOrphanBatteriesStore } from "@/store/orphan-batteries";
import { useChargingStore } from "@/store/charging";
import { useAccess } from "@/lib/access";
import { fmtEatTime } from "@/lib/pricing/format";
import { cn } from "@/lib/utils";
import {
  act, allowedActions, checkNote, EVENT_LABELS, inDays, lastDays, matchesSearch, noteRequired, NOTE_MAX,
  STATUS_LABELS, weekKpis,
} from "@/lib/orphan-batteries/rules";
import { detailQuery, isAlertId } from "@/lib/orphan-batteries/return-link";
import type { OrphanAction, OrphanAlert, OrphanEventKind, OrphanStatus } from "@/lib/orphan-batteries/types";
import { useOrphanAlerts } from "./use-orphan-alerts";

// ── Labels & styles (the Tampering Alerts table's, so the two review pages read alike) ──

const STATUS_COLORS: Record<OrphanStatus, string> = {
  pending:       "bg-amber-50 text-amber-700",
  approved:      "bg-emerald-50 text-emerald-700",
  rejected:      "bg-slate-100 text-slate-500",
  investigating: "bg-blue-50 text-blue-700",
};

const EVENT_DOT: Record<OrphanEventKind, string> = {
  detected:      "bg-slate-400",
  approved:      "bg-emerald-500",
  rejected:      "bg-red-500",
  investigating: "bg-blue-500",
  note:          "bg-blue-300",
  reopened:      "bg-amber-500",
};

const LABEL = "px-2 py-0.5 rounded text-[10px] font-semibold whitespace-nowrap";
const ACTION =
  "inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 transition-colors whitespace-nowrap";
const APPROVE =
  "inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold border border-emerald-700 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 transition-colors";
const REJECT =
  "inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold border border-red-700 bg-red-50 text-red-700 hover:bg-red-100 transition-colors";
const FIELD =
  "text-xs border border-slate-200 rounded-lg px-2.5 py-1.5 bg-white focus:outline-none focus:ring-2 focus:ring-[#7c3aed]/20 text-slate-600";

const STATUS_OPTIONS: [string, string][] = [
  ["", "All Status"],
  ...(Object.entries(STATUS_LABELS) as [string, string][]),
];

const DATE_LABELS: Record<string, string> = { today: "Today", "7d": "Last 7 days", "30d": "Last 30 days" };
const DATE_DAYS: Record<string, number> = { today: 1, "7d": 7, "30d": 30 };
const PER_PAGE_OPTIONS = [25, 50, 100];
const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** How long the alert a user came back to stays highlighted. */
const HIGHLIGHT_MS = 2000;

/**
 * The list's state as it arrives in the URL (kept there with replace, so a
 * refresh, browser Back and "Back to alert" all land on the same view).
 * Anything unknown or malformed falls back to the default.
 */
function stateFromUrl(params: URLSearchParams) {
  const status = params.get("status") ?? "";
  const start = params.get("start") ?? "", end = params.get("end") ?? "";
  const range = DAY.test(start) && DAY.test(end) ? { from: start, to: end } : null;
  let date = params.get("date") ?? "";
  if (date === "custom" ? !range : !DATE_DAYS[date]) date = "";
  const page = Number(params.get("page"));
  const per = Number(params.get("per"));
  const alert = params.get("alert");
  return {
    search: params.get("q") ?? "",
    status: status in STATUS_LABELS ? status : "",
    date,
    range: date === "custom" ? range : null,
    page: Number.isInteger(page) && page > 1 ? page : 1,
    per: PER_PAGE_OPTIONS.includes(per) ? per : 25,
    alert: isAlertId(alert) ? alert : null,
  };
}

/** "01 Dec 2026" in EAT, whatever the viewer's zone. */
const fmtEatDay = (iso: string) =>
  new Date(iso).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: "Africa/Nairobi" });

/** "01 Dec 2026, 14:05:32" in EAT. */
const fmtEatFull = (iso: string) => `${fmtEatDay(iso)}, ${fmtEatTime(iso)}`;

// ── The note dialog, one for every action ────────────────────────────────────

const DIALOG: Record<OrphanAction, { title: string; about: string; label: string; confirm: string; done: string }> = {
  approve: {
    title: "Approve", about: "Confirms this was an orphan battery.",
    label: "Note (optional)", confirm: "Approve", done: "Alert approved",
  },
  reject: {
    title: "Reject", about: "Marks this alert as a false positive. Your reason is the feedback engineering gets.",
    label: "Reason for rejecting", confirm: "Reject", done: "Alert rejected",
  },
  investigate: {
    title: "Investigate", about: "Keeps the alert open as Investigating. It can be approved or rejected later.",
    label: "Investigation note", confirm: "Start investigation", done: "Investigation started",
  },
  note: {
    title: "Add note to", about: "Adds to the alert's history. The alert stays Investigating.",
    label: "Note", confirm: "Add note", done: "Note added",
  },
  reopen: {
    title: "Reopen", about: "Puts the alert back to Pending so it can be decided again. Its history is kept.",
    label: "Reason for reopening", confirm: "Reopen", done: "Alert reopened",
  },
};

function NoteDialog({
  target, onClose, onConfirm,
}: {
  target: { alert: OrphanAlert; action: OrphanAction };
  onClose: () => void;
  onConfirm: (note: string) => void;
}) {
  const [note, setNote] = useState("");
  const { alert, action } = target;
  const text = DIALOG[action];
  const checked = checkNote(note, action);
  const tooLong = note.trim().length > NOTE_MAX;

  return (
    <Modal open title={`${text.title} ${alert.id}`} onClose={onClose} className="max-w-md">
      <div className="space-y-4">
        <div className="bg-slate-50 rounded-lg p-3 text-xs space-y-1.5">
          {([
            ["Battery serial", alert.batterySerial],
            ["Swap station", alert.stationCode],
            ["Detected", `${fmtEatFull(alert.detectedAt)} EAT`],
          ] as const).map(([k, v]) => (
            <div key={k} className="flex justify-between gap-3">
              <span className="text-slate-500 shrink-0">{k}</span>
              <span className="font-medium text-slate-700 text-right">{v}</span>
            </div>
          ))}
        </div>

        <div>
          <label htmlFor="orphan-note" className="block text-xs font-semibold text-slate-600 mb-1">{text.label}</label>
          <p className="text-[11px] text-slate-400 mb-1.5">
            {text.about} Recorded with your email and the time.{noteRequired(action) ? " Required." : ""}
          </p>
          <textarea
            id="orphan-note"
            rows={3}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Add a note…"
            autoFocus
            aria-invalid={tooLong}
            className={cn(
              "w-full text-sm border border-slate-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-[#7c3aed]/20 focus:border-[#7c3aed] resize-none",
              tooLong && "border-red-400"
            )}
          />
          <div className="flex justify-between gap-3 mt-1 text-[11px]">
            <span className="text-red-600" role="alert">{tooLong && !checked.ok ? checked.message : ""}</span>
            <span className={cn("tabular-nums shrink-0", tooLong ? "text-red-600" : "text-slate-400")}>
              {note.trim().length}/{NOTE_MAX}
            </span>
          </div>
        </div>

        <div className="flex gap-2">
          <Button variant="ghost" onClick={onClose} className="flex-1">Cancel</Button>
          <Button
            onClick={() => checked.ok && onConfirm(checked.value)}
            disabled={!checked.ok}
            className={cn("flex-1", action === "approve" && "bg-emerald-600 hover:bg-emerald-700 text-white")}
          >
            {text.confirm}
          </Button>
        </div>
      </div>
    </Modal>
  );
}

// ── Audit trail (the expanded row) ───────────────────────────────────────────

/** The row's serial and station cells, which describe the trail's links to screen readers. */
const serialCellId = (alertId: string) => `orphan-${alertId}-serial`;
const stationCellId = (alertId: string) => `orphan-${alertId}-station`;

function AuditTrail({
  alert, batteryHref, stationHref,
}: {
  alert: OrphanAlert;
  /** The battery's page in Battery Tracking; null when the viewer can't open it. */
  batteryHref: string | null;
  /** The station's entry in Zeno Charging Network; null when it has none or the viewer can't open it. */
  stationHref: string | null;
}) {
  // The detection itself is the row's own Detected column, so the trail lists only what people did.
  const events = alert.history.filter((ev) => ev.kind !== "detected");
  return (
    <AuditTrailPanel
      id={trailPanelId(alert.id)}
      title="History"
      actions={(batteryHref || stationHref) && (
        <div className="flex flex-wrap items-center gap-2">
          {batteryHref && (
            <TrailLinkButton href={batteryHref} describedBy={serialCellId(alert.id)}>
              View in Battery Tracking
            </TrailLinkButton>
          )}
          {stationHref && (
            <TrailLinkButton href={stationHref} describedBy={stationCellId(alert.id)}>
              View in Charging Network
            </TrailLinkButton>
          )}
        </div>
      )}
    >
      {events.length === 0 && <p className="text-xs text-slate-400">No actions yet.</p>}
      <div className="space-y-3">
        {events.map((ev, i) => (
          <div key={i} className="flex items-start gap-3">
            <div className="flex flex-col items-center self-stretch">
              <div className={cn("w-2.5 h-2.5 rounded-full shrink-0 mt-0.5", EVENT_DOT[ev.kind])} />
              {i < events.length - 1 && <div className="w-px flex-1 bg-slate-200 my-1" style={{ minHeight: 12 }} />}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-xs font-medium text-slate-700">{EVENT_LABELS[ev.kind]}</span>
                <span className="text-[10px] text-slate-400">{fmtEatFull(ev.at)} EAT</span>
              </div>
              {ev.byEmail && (
                <p className="text-[11px] text-slate-500 mt-0.5">
                  by {ev.byEmail}{ev.byName ? ` (${ev.byName})` : ""}
                </p>
              )}
              {ev.note && <p className="text-[11px] text-slate-600 mt-0.5 whitespace-pre-wrap break-words max-w-3xl">{ev.note}</p>}
            </div>
          </div>
        ))}
      </div>
    </AuditTrailPanel>
  );
}

// ── Main view ────────────────────────────────────────────────────────────────

const HEADERS = ["Alert ID", "Battery serial", "IMEI", "Swap station", "Detected (EAT)", "Status", "Actions"];

export function OrphanBatteryTable() {
  const user = useAuthStore((s) => s.user);
  const access = useAccess();
  const canWrite = access.canWrite("orphan_battery");
  // Battery Tracking is its own feature: no link for someone who can't open it.
  const canOpenBattery = access.canView("battery_tracking");
  const data = useOrphanAlerts();
  const save = useOrphanBatteriesStore((s) => s.save);
  // Zeno Charging Network is its own feature too. Each BS code maps to that station's entry there.
  const canOpenStation = access.canView("charging");
  const chargingAssets = useChargingStore((s) => s.assets);
  const stationEntry = useMemo(() => {
    const byCode: Record<string, string> = {};
    if (!canOpenStation) return byCode;
    for (const a of chargingAssets) {
      if (a.assetType === "Swap Station" && a.assetId && !a.archivedAt) byCode[a.assetId] = a.id;
    }
    return byCode;
  }, [chargingAssets, canOpenStation]);

  // The filters and page start from the URL: a refresh, browser Back or "Back to alert" from a detail page.
  const params = useSearchParams();
  const [initial] = useState(() => stateFromUrl(params));
  const [search, setSearch]             = useState(initial.search);
  const [statusFilter, setStatusFilter] = useState(initial.status);
  const [dateFilter, setDateFilter]     = useState(initial.date);
  const [dateRange, setDateRange]       = useState<DayRange | null>(initial.range);
  const [expandedId, setExpandedId]     = useState<string | null>(null);
  const [target, setTarget]             = useState<{ alert: OrphanAlert; action: OrphanAction } | null>(null);
  const [page, setPage]                 = useState(initial.page);
  const [perPage, setPerPage]           = useState(initial.per);
  /** The alert "Back to alert" returned to, until the list has landed on it. */
  const [landingId, setLandingId]       = useState<string | null>(initial.alert);
  /** That alert, briefly highlighted once landed on. */
  const [highlightId, setHighlightId]   = useState<string | null>(null);
  /** That alert, when the restored filters leave it out. */
  const [missingId, setMissingId]       = useState<string | null>(null);
  /** Bumped on each landing, to scroll to the row and focus its Trail after it renders. */
  const [landedTick, setLandedTick]     = useState(0);
  const liveRef = useRef<HTMLSpanElement>(null);

  const alerts = useMemo(() => data?.rows ?? [], [data]);
  const now = data?.loadedAt ?? 0;

  const filtered = useMemo(() => {
    const days =
      dateFilter === "custom" ? dateRange :
      DATE_DAYS[dateFilter]   ? lastDays(now, DATE_DAYS[dateFilter]) : null;
    return alerts.filter((a) =>
      (!statusFilter || a.status === statusFilter) &&
      (!days || inDays(a.detectedAt, days)) &&
      matchesSearch(a, search)
    );
  }, [alerts, search, statusFilter, dateFilter, dateRange, now]);

  // Back to the first page whenever the search or a filter changes (adjusted
  // during render, as the Tampering Alerts table does).
  const filterKey = `${search}|${statusFilter}|${dateFilter}|${dateRange?.from}|${dateRange?.to}`;
  const [prevFilterKey, setPrevFilterKey] = useState(filterKey);
  if (filterKey !== prevFilterKey) {
    setPrevFilterKey(filterKey);
    setPage(1);
  }

  // Landing on the alert we came back to, once the rows exist: its page, its Trail open.
  // Adjusted during render, as above (and after it, so a "Show it" that clears the
  // filters lands on the alert's page rather than the first).
  if (landingId && data) {
    setLandingId(null);
    const i = filtered.findIndex((a) => a.id === landingId);
    if (i >= 0) {
      setPage(Math.floor(i / perPage) + 1);
      setExpandedId(landingId);
      setHighlightId(landingId);
      setMissingId(null);
      setLandedTick((t) => t + 1);
    } else {
      setMissingId(landingId);
    }
  }

  // After the landing renders: the row in view, focus on its Trail, and a word for screen readers.
  useEffect(() => {
    if (!landedTick || !highlightId) return;
    const toggle = document.querySelector<HTMLElement>(`button[aria-controls="${CSS.escape(trailPanelId(highlightId))}"]`);
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    toggle?.closest("tr")?.scrollIntoView({ block: "center", behavior: reduce ? "auto" : "smooth" });
    toggle?.focus({ preventScroll: true });
    if (liveRef.current) liveRef.current.textContent = `Returned to alert ${highlightId}. Trail expanded.`;
    const timer = window.setTimeout(() => setHighlightId(null), HIGHLIGHT_MS);
    return () => window.clearTimeout(timer);
    // Only on a landing, not every time the highlight changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [landedTick]);

  // The list's state, for the URL and for the Trail's links (so "Back to alert" restores it).
  const listState = useMemo(() => {
    const q = new URLSearchParams();
    if (search) q.set("q", search);
    if (statusFilter) q.set("status", statusFilter);
    if (dateFilter) q.set("date", dateFilter);
    if (dateFilter === "custom" && dateRange) { q.set("start", dateRange.from); q.set("end", dateRange.to); }
    if (page > 1) q.set("page", String(page));
    if (perPage !== 25) q.set("per", String(perPage));
    return q;
  }, [search, statusFilter, dateFilter, dateRange, page, perPage]);

  // Kept in the URL with replace, never push. This also drops the `alert` we arrived with,
  // so a refresh doesn't land again and Back doesn't loop.
  useEffect(() => {
    const query = listState.toString();
    const next = `${window.location.pathname}${query ? `?${query}` : ""}`;
    if (next !== `${window.location.pathname}${window.location.search}`) {
      window.history.replaceState(window.history.state, "", next);
    }
  }, [listState]);

  // An action can take a row out of a filtered list: step back if this page is now past the end.
  const lastPage = Math.max(1, Math.ceil(filtered.length / perPage));
  const current = Math.min(page, lastPage);
  const paginated = useMemo(
    () => filtered.slice((current - 1) * perPage, current * perPage),
    [filtered, current, perPage]
  );

  const kpis = useMemo(() => (data ? weekKpis(alerts, now) : null), [data, alerts, now]);
  const kpi = (n: number | undefined) => n ?? "–";

  const hasFilters = !!(search || statusFilter || dateFilter);
  const clearFilters = () => { setSearch(""); setStatusFilter(""); setDateFilter(""); setDateRange(null); };

  // "Show it": drop every filter, then land on the alert as on return (Swap Transactions' pattern).
  const showMissing = () => {
    clearFilters();
    setLandingId(missingId);
  };
  const missingExists = !!missingId && alerts.some((a) => a.id === missingId);

  const handleConfirm = (note: string, at: number) => {
    if (!target) return;
    const { alert, action } = target;
    // The alert as it is now, which may have moved on since the dialog opened.
    const latest = alerts.find((a) => a.id === alert.id) ?? alert;
    const result = act(
      latest, action, note,
      { email: user?.email ?? "", name: user?.name ?? "", canWrite, now: at },
      alert.status
    );
    setTarget(null);
    if (!result.ok) {
      toast.error("Not saved", result.message);
      return;
    }
    save(result.value);
    setExpandedId(alert.id);
    toast.success(DIALOG[action].done, `${alert.id} · recorded as ${user?.email}.`);
  };

  return (
    <div className="flex flex-col flex-1 min-h-0 gap-4">
      {/* Last 7 days, by detection date. Search and filters don't change these. */}
      <StatGrid>
        <StatCard label="Detected" value={kpi(kpis?.detected)} />
        <StatCard label="Approved" value={kpi(kpis?.approved)} valueColor="text-emerald-600" />
        <StatCard label="Rejected" value={kpi(kpis?.rejected)} />
        <StatCard label="Investigating" value={kpi(kpis?.investigating)} valueColor="text-blue-600" />
      </StatGrid>

      {/* Search and filters */}
      <div className="bg-white rounded-xl border border-slate-200 px-4 py-2.5 flex items-center gap-3 flex-wrap">
        <div className="relative">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />
          <input
            value={search} onChange={(e) => setSearch(e.target.value)}
            placeholder="Search alert ID, serial, IMEI, BS code…"
            aria-label="Search orphan battery alerts"
            className="pl-8 pr-3 py-1.5 text-xs border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-[#7c3aed]/20 focus:border-[#7c3aed] w-72"
          />
        </div>

        <select
          value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}
          aria-label="Status" className={FIELD}
        >
          {STATUS_OPTIONS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>

        <DateRangeFilter
          value={dateFilter}
          range={dateRange}
          onChange={(v, r) => { setDateFilter(v); setDateRange(r); }}
          className={FIELD}
        />

        {hasFilters && <ClearFiltersButton onClick={clearFilters} />}
      </div>

      {/* The active filters as chips; × removes one. The search shows in its own box. */}
      {(statusFilter || dateFilter) && (
        <FilterChips>
          {statusFilter && (
            <FilterChip
              label="Status"
              value={STATUS_LABELS[statusFilter as OrphanStatus] ?? statusFilter}
              removeLabel="Remove Status filter"
              onRemove={() => setStatusFilter("")}
            />
          )}
          {dateFilter && (
            <FilterChip
              label="Detected"
              value={dateFilter === "custom" ? (dateRange ? rangeLabel(dateRange) : "Custom range") : DATE_LABELS[dateFilter] ?? dateFilter}
              removeLabel="Remove Detected filter"
              onRemove={() => { setDateFilter(""); setDateRange(null); }}
            />
          )}
        </FilterChips>
      )}

      {/* Where the alert we came back to went, when the restored filters leave it out. */}
      {missingId && (
        <div role="status" className="shrink-0 bg-white rounded-xl border border-slate-200 px-4 py-2.5 flex items-center gap-3">
          <span className="text-xs text-slate-600">Alert {missingId} isn&apos;t in the current view.</span>
          {missingExists && hasFilters && (
            <button type="button" onClick={showMissing} className="text-xs text-slate-400 hover:text-slate-600">Show it</button>
          )}
          <button
            type="button"
            onClick={() => setMissingId(null)}
            aria-label="Dismiss"
            className="ml-auto p-1 rounded-lg hover:bg-slate-100 text-slate-500"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}
      <span ref={liveRef} aria-live="polite" className="sr-only" />

      {/* Table */}
      <div className="flex flex-col flex-1 min-h-0 bg-white rounded-xl border border-slate-200 overflow-hidden">
        <div className="flex-1 min-h-0 overflow-auto">
          <table className="w-full text-xs min-w-[980px]">
            <thead className="border-b border-slate-200 bg-slate-50 sticky top-0 z-10">
              <tr>
                {HEADERS.map((h) => (
                  <th key={h} className={cn("text-left px-2 py-2.5 text-[10px] font-bold text-slate-400 uppercase tracking-wider whitespace-nowrap", h === "Actions" && "border-l border-slate-200")}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data && filtered.length === 0 && (
                <tr>
                  <td colSpan={HEADERS.length} className="text-center py-16">
                    <BatteryWarning className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                    <p className="text-slate-400">
                      {hasFilters ? "No alerts match your search or filters" : "No orphan battery alerts"}
                    </p>
                    {hasFilters && <ClearFiltersButton onClick={clearFilters} className="mt-3" />}
                  </td>
                </tr>
              )}
              {paginated.map((alert) => {
                const expanded = expandedId === alert.id;
                const actions = allowedActions(alert.status, canWrite);
                const toggle = () => setExpandedId(expanded ? null : alert.id);
                // Where the trail's buttons go: the pages the serial and BS code used to link to.
                // They carry the alert and this list's state, for the detail page's "Back to alert".
                const back = detailQuery(alert.id, listState);
                const batteryHref = canOpenBattery
                  ? `/battery-tracking/${encodeURIComponent(alert.batterySerial)}?${back}`
                  : null;
                const stationHref = stationEntry[alert.stationCode]
                  ? `/zeno-charging/${stationEntry[alert.stationCode]}?${back}`
                  : null;
                return (
                  <Fragment key={alert.id}>
                    {/* A click on the row opens its trail too, as on Swap Transactions; the Trail
                        button stays the keyboard and screen reader control. */}
                    <tr
                      onClick={trailRowClick(toggle)}
                      className={cn(
                        "hover:bg-slate-50 transition-colors motion-reduce:transition-none cursor-pointer",
                        expanded && "bg-slate-50",
                        // The alert we came back to, for a moment: Swap Transactions' returned-row tint.
                        highlightId === alert.id && "bg-zeno-teal/5 dark:bg-(--sidebar-text)/10"
                      )}
                    >
                      <td className="px-2 py-2.5 font-mono text-slate-700 whitespace-nowrap">
                        <CopyButton value={alert.id} label="Alert ID" />
                      </td>
                      {/* Plain text: the trail's "View in Battery Tracking" opens the battery. */}
                      <td id={serialCellId(alert.id)} className="px-2 py-2.5 font-mono text-[11px] whitespace-nowrap text-slate-600">
                        {alert.batterySerial}
                      </td>
                      <td className="px-2 py-2.5 font-mono text-[11px] text-slate-500 whitespace-nowrap">
                        <CopyButton value={alert.imei} label="IMEI" />
                      </td>
                      {/* Plain text: the trail's "View in Charging Network" opens the station. */}
                      <td id={stationCellId(alert.id)} className="px-2 py-2.5 font-mono whitespace-nowrap text-slate-700">
                        {alert.stationCode}
                      </td>
                      <td className="px-2 py-2.5 text-slate-600 whitespace-nowrap text-[11px]">
                        {fmtEatDay(alert.detectedAt)}
                        <br />
                        <span className="text-slate-400 tabular-nums">{fmtEatTime(alert.detectedAt)}</span>
                      </td>
                      {/* Who acted and when is in the row's history. */}
                      <td className="px-2 py-2.5">
                        <span className={cn(LABEL, STATUS_COLORS[alert.status])}>{STATUS_LABELS[alert.status]}</span>
                      </td>
                      {/* A thin divider keeps information and actions apart. */}
                      {/* Clicks anywhere in Actions, buttons or not, leave the row alone, as on Swap Transactions. */}
                      <td className="px-2 py-2.5 border-l border-slate-200" onClick={(e) => e.stopPropagation()}>
                        <div className="flex items-center gap-1 whitespace-nowrap">
                          {actions.includes("approve") && (
                            <button onClick={() => setTarget({ alert, action: "approve" })} className={APPROVE}>
                              <CheckCircle2 className="w-3 h-3 text-emerald-700" /> Approve
                            </button>
                          )}
                          {actions.includes("reject") && (
                            <button onClick={() => setTarget({ alert, action: "reject" })} className={REJECT}>
                              <XCircle className="w-3 h-3 text-red-700" /> Reject
                            </button>
                          )}
                          {actions.includes("investigate") && (
                            <button onClick={() => setTarget({ alert, action: "investigate" })} className={ACTION}>
                              <AlertTriangle className="w-3 h-3 text-blue-700" /> Investigate
                            </button>
                          )}
                          {actions.includes("note") && (
                            <button onClick={() => setTarget({ alert, action: "note" })} className={ACTION}>
                              <MessageSquarePlus className="w-3 h-3 text-blue-700" /> Add note
                            </button>
                          )}
                          {actions.includes("reopen") && (
                            <button onClick={() => setTarget({ alert, action: "reopen" })} className={ACTION}>
                              <RotateCcw className="w-3 h-3 text-amber-700" /> Reopen
                            </button>
                          )}
                          <TrailToggle expanded={expanded} controls={trailPanelId(alert.id)} onClick={toggle} />
                        </div>
                      </td>
                    </tr>

                    {expanded && (
                      <tr>
                        <td colSpan={HEADERS.length} className="p-0">
                          <AuditTrail alert={alert} batteryHref={batteryHref} stationHref={stationHref} />
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
        <Pagination total={filtered.length} page={current} perPage={perPage} onPage={setPage} onPerPage={setPerPage} />
      </div>

      {/* Keyed by alert and action, so each one opens with an empty note. */}
      {target && (
        <NoteDialog
          key={`${target.alert.id}|${target.action}`}
          target={target}
          onClose={() => setTarget(null)}
          onConfirm={(note) => handleConfirm(note, Date.now())}
        />
      )}
    </div>
  );
}
