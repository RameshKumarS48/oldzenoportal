"use client";

import { Fragment, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle, ArrowRight, BatteryWarning, CheckCircle2, ChevronDown, ChevronUp, MessageSquarePlus, RotateCcw, Search, XCircle,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { Pagination } from "@/components/ui/Pagination";
import { StatCard, StatGrid } from "@/components/ui/stat-card";
import { CopyButton } from "@/components/ui/CopyButton";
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
  act, allowedActions, checkNote, EVENT_LABELS, inDays, lastAction, lastDays, matchesSearch, noteRequired, NOTE_MAX,
  STATUS_LABELS, weekKpis,
} from "@/lib/orphan-batteries/rules";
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
  "inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 transition-colors whitespace-nowrap";
const APPROVE =
  "inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold border border-emerald-700 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 transition-colors";
const REJECT =
  "inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold border border-red-700 bg-red-50 text-red-700 hover:bg-red-100 transition-colors";
/** The Portal's teal link, lightened in dark mode. */
const LINK = "font-medium text-zeno-teal dark:text-(--sidebar-text) underline-offset-2 hover:underline rounded";
const FIELD =
  "text-xs border border-slate-200 rounded-lg px-2.5 py-1.5 bg-white focus:outline-none focus:ring-2 focus:ring-[#7c3aed]/20 text-slate-600";

const STATUS_OPTIONS: [string, string][] = [
  ["", "All Status"],
  ...(Object.entries(STATUS_LABELS) as [string, string][]),
];

const DATE_LABELS: Record<string, string> = { today: "Today", "7d": "Last 7 days", "30d": "Last 30 days" };
const DATE_DAYS: Record<string, number> = { today: 1, "7d": 7, "30d": 30 };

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

// ── History (the expanded row) ───────────────────────────────────────────────

function History({ alert }: { alert: OrphanAlert }) {
  return (
    <div className="px-6 py-4 bg-slate-50 border-t border-slate-100">
      <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-3">History</p>
      <div className="space-y-3">
        {alert.history.map((ev, i) => (
          <div key={i} className="flex items-start gap-3">
            <div className="flex flex-col items-center self-stretch">
              <div className={cn("w-2.5 h-2.5 rounded-full shrink-0 mt-0.5", EVENT_DOT[ev.kind])} />
              {i < alert.history.length - 1 && <div className="w-px flex-1 bg-slate-200 my-1" style={{ minHeight: 12 }} />}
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
    </div>
  );
}

// ── Main view ────────────────────────────────────────────────────────────────

const HEADERS = ["Alert ID", "Battery serial", "IMEI", "Swap station", "Detected (EAT)", "Status", "Battery", "Actions"];

export function OrphanBatteryTable() {
  const user = useAuthStore((s) => s.user);
  const access = useAccess();
  const canWrite = access.canWrite("swap_info");
  // Battery Tracking is its own feature: no link for someone who can't open it.
  const canOpenBattery = access.canView("vehicle");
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

  const [search, setSearch]             = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [dateFilter, setDateFilter]     = useState("");
  const [dateRange, setDateRange]       = useState<DayRange | null>(null);
  const [expandedId, setExpandedId]     = useState<string | null>(null);
  const [target, setTarget]             = useState<{ alert: OrphanAlert; action: OrphanAction } | null>(null);
  const [page, setPage]                 = useState(1);
  const [perPage, setPerPage]           = useState(25);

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
        <StatCard label="Detected" sublabel="Last 7 days" value={kpi(kpis?.detected)} />
        <StatCard label="Approved" sublabel="Last 7 days" value={kpi(kpis?.approved)} valueColor="text-emerald-600" />
        <StatCard label="Rejected" sublabel="Last 7 days" value={kpi(kpis?.rejected)} />
        <StatCard label="Investigating" sublabel="Last 7 days" value={kpi(kpis?.investigating)} valueColor="text-blue-600" />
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
        <span className="ml-auto text-xs text-slate-400">{filtered.length} alert{filtered.length !== 1 ? "s" : ""}</span>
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

      {/* Table */}
      <div className="flex flex-col flex-1 min-h-0 bg-white rounded-xl border border-slate-200 overflow-hidden">
        <div className="flex-1 min-h-0 overflow-auto">
          <table className="w-full text-xs min-w-[980px]">
            <thead className="border-b border-slate-200 bg-slate-50 sticky top-0 z-10">
              <tr>
                {HEADERS.map((h) => (
                  <th key={h} className={cn("text-left px-2.5 py-2.5 text-[10px] font-bold text-slate-400 uppercase tracking-wider whitespace-nowrap", h === "Actions" && "border-l border-slate-200")}>{h}</th>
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
                const last = lastAction(alert);
                const actions = allowedActions(alert.status, canWrite);
                const toggle = () => setExpandedId(expanded ? null : alert.id);
                return (
                  <Fragment key={alert.id}>
                    <tr
                      className={cn("hover:bg-slate-50 transition-colors cursor-pointer align-top", expanded && "bg-slate-50")}
                      onClick={toggle}
                    >
                      <td className="px-2.5 py-2.5 font-mono text-slate-700 whitespace-nowrap">
                        <CopyButton value={alert.id} label="Alert ID" />
                      </td>
                      <td className="px-2.5 py-2.5 font-mono text-[11px] text-slate-600 whitespace-nowrap">
                        <CopyButton value={alert.batterySerial} label="Battery serial" />
                      </td>
                      <td className="px-2.5 py-2.5 font-mono text-[11px] text-slate-500 whitespace-nowrap">
                        <CopyButton value={alert.imei} label="IMEI" />
                      </td>
                      {/* The BS code opens the station's entry in Zeno Charging Network. */}
                      <td className="px-2.5 py-2.5 font-mono whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                        {stationEntry[alert.stationCode] ? (
                          <Link
                            href={`/zeno-charging/${stationEntry[alert.stationCode]}`}
                            aria-label={`Open swap station ${alert.stationCode} in Zeno Charging Network`}
                            className={LINK}
                          >
                            {alert.stationCode}
                          </Link>
                        ) : (
                          <span className="text-slate-700">{alert.stationCode}</span>
                        )}
                      </td>
                      <td className="px-2.5 py-2.5 text-slate-600 whitespace-nowrap text-[11px]">
                        {fmtEatDay(alert.detectedAt)}
                        <br />
                        <span className="text-slate-400 tabular-nums">{fmtEatTime(alert.detectedAt)}</span>
                      </td>
                      {/* The status, then who last acted and when. */}
                      <td className="px-2.5 py-2.5">
                        <span className={cn(LABEL, STATUS_COLORS[alert.status])}>{STATUS_LABELS[alert.status]}</span>
                        {last && (
                          <p className="mt-1.5 text-[10px] leading-snug text-slate-400">
                            <span className="text-slate-500 break-all">{last.byEmail}</span>
                            <br />
                            <span className="tabular-nums whitespace-nowrap">{fmtEatFull(last.at)}</span>
                          </p>
                        )}
                      </td>
                      <td className="px-2.5 py-2.5 whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                        {canOpenBattery ? (
                          <Link
                            href={`/battery-tracking/${encodeURIComponent(alert.batterySerial)}`}
                            aria-label={`View battery ${alert.batterySerial} in Battery Tracking`}
                            className={cn(LINK, "inline-flex items-center gap-1 text-[11px]")}
                          >
                            View battery <ArrowRight className="w-3 h-3" />
                          </Link>
                        ) : (
                          <span className="text-slate-300">–</span>
                        )}
                      </td>
                      {/* A thin divider keeps information and actions apart. */}
                      <td className="px-2.5 py-2.5 border-l border-slate-200" onClick={(e) => e.stopPropagation()}>
                        <div className="flex items-center gap-1 flex-wrap w-[172px]">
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
                          <button
                            onClick={toggle}
                            aria-expanded={expanded}
                            aria-label={`History of ${alert.id}`}
                            title="History"
                            className="ml-auto p-1.5 rounded text-slate-500 hover:bg-slate-100 transition-colors"
                          >
                            {expanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                          </button>
                        </div>
                      </td>
                    </tr>

                    {expanded && (
                      <tr>
                        <td colSpan={HEADERS.length} className="p-0">
                          <History alert={alert} />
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
