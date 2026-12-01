"use client";

/**
 * The one search box. On a card, nothing typed, it browses the KPI catalogue:
 * Category › Subcategory › KPI, and picking a KPI makes the card. The raw
 * data (records, their numbers and groups) sits under "Browse all data".
 * Typing searches everything at once: KPIs, records, numbers and metrics.
 * Funnel steps, flows and retention pick records only, straight away.
 */
import { useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, Database, Search } from "lucide-react";
import { kpiCategories, kpiItem, kpisIn, kpiSubcategories, searchRegistry, subCategories, type SearchItem } from "@/lib/dashboards/search";
import { cn } from "@/lib/utils";
import { useRegistry, type Me } from "../api";

const SECTIONS: [SearchItem["kind"], string][] = [["kpi", "KPIs"], ["record", "Records"], ["number", "Numbers"], ["metric", "Metrics"]];

type Level =
  | { at: "top" }
  | { at: "category"; category: string }
  | { at: "sub"; category: string; sub: string }
  | { at: "records" }
  | { at: "record"; record: string; from: Level };

const ROW = "flex w-full items-center justify-between gap-3 py-1.5 pr-3 text-left hover:bg-slate-50 focus:bg-slate-50 focus:outline-none";
const HEADING = "sticky top-0 bg-slate-50 px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400";
const LIST = "mt-2 max-h-[46vh] overflow-auto rounded-lg border border-slate-200";

export function RegistrySearch({ me, only, placeholder, onPick, autoFocus = true }: {
  me: Me;
  /** Records only, for funnel steps, flows and retention. */
  only?: "record";
  placeholder: string;
  onPick: (item: SearchItem) => void;
  autoFocus?: boolean;
}) {
  const registry = useRegistry();
  const [query, setQuery] = useState("");
  const [pages, setPages] = useState(1);
  // Browsing on a card starts at the KPI categories; records-only pickers start at the records.
  const [level, setLevel] = useState<Level>(only ? { at: "records" } : { at: "top" });
  const browsing = !query.trim();

  const result = useMemo(() => {
    const items: SearchItem[] = [];
    let hasMore = false;
    for (let page = 0; page < pages; page++) {
      const r = searchRegistry(registry, query, { page, pageSize: 12, canView: me.canViewRecord, only });
      items.push(...r.items);
      hasMore = r.hasMore;
    }
    return { items, hasMore };
  }, [registry, query, pages, me.canViewRecord, only]);

  const next = (arrow: boolean, sub: string) => (
    <span className="flex shrink-0 items-center gap-1 text-[11px] text-slate-400">{sub}{arrow && <ChevronRight className="h-3.5 w-3.5 text-slate-300" />}</span>
  );
  const pick = (item: SearchItem, indent = false) => (
    <button key={item.key} type="button" onClick={() => onPick(item)} className={cn(ROW, indent ? "pl-5" : "pl-3")}>
      <span className="truncate text-sm text-slate-800">{item.label}</span>
      {next(false, item.sub)}
    </button>
  );
  const open = (key: string, label: string, sub: string, to: Level, icon?: React.ReactNode) => (
    <button key={key} type="button" onClick={() => { setLevel(to); setPages(1); }} className={cn(ROW, "pl-3")}>
      <span className="flex min-w-0 items-center gap-1.5 truncate text-sm text-slate-800">{icon}{label}</span>
      {next(true, sub)}
    </button>
  );
  /** A record opens its own sub-categories on a card; elsewhere it's picked straight away. */
  const record = (item: SearchItem, from: Level) =>
    only ? pick(item) : open(item.key, item.label, item.sub, { at: "record", record: item.measure.record, from });

  // ── Breadcrumb in place of the search box while drilling in ────────────────
  const crumb = (back: Level, backLabel: string, here: string) => (
    <div className="flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-1.5 py-1.5">
      <button type="button" autoFocus onClick={() => setLevel(back)} aria-label={`Back to ${backLabel}`} className="inline-flex shrink-0 items-center gap-0.5 rounded px-1 py-0.5 text-xs font-medium text-zeno-teal hover:bg-slate-50">
        <ChevronLeft className="h-3.5 w-3.5" /> {backLabel}
      </button>
      <span className="text-slate-300">/</span>
      <span className="truncate text-sm font-medium text-slate-800">{here}</span>
    </div>
  );

  if (level.at === "category") {
    const subs = kpiSubcategories(registry, level.category, me.canViewRecord);
    return (
      <div>
        {crumb({ at: "top" }, "All categories", level.category)}
        <div className={LIST}>{subs.map((s) => open(s.name, s.name, `${s.count} KPI${s.count > 1 ? "s" : ""}`, { at: "sub", category: level.category, sub: s.name }))}</div>
      </div>
    );
  }
  if (level.at === "sub") {
    const kpis = kpisIn(registry, level.category, level.sub, me.canViewRecord);
    return (
      <div>
        {crumb({ at: "category", category: level.category }, level.category, level.sub)}
        <div className={LIST}>
          {kpis.map((k) => (
            <button key={k.id} type="button" onClick={() => onPick(kpiItem(k))} title={`Built from: ${k.inputs.join(", ")}`} className={cn(ROW, "pl-3")}>
              <span className="min-w-0">
                <span className="block truncate text-sm text-slate-800">{k.name}</span>
                <span className="block truncate text-[11px] text-slate-400">{k.inputs.join(" · ")}</span>
              </span>
            </button>
          ))}
        </div>
      </div>
    );
  }
  if (level.at === "record") {
    const subs = subCategories(registry, level.record);
    const name = registry.records.find((r) => r.id === level.record)?.name ?? "";
    if (subs) return (
      <div>
        {crumb(level.from, level.from.at === "records" ? "All data" : "Search", name)}
        <div className={LIST}>
          {pick(subs.all)}
          {subs.measures.length > 0 && <><p className={HEADING}>Measure</p>{subs.measures.map((i) => pick(i, true))}</>}
          {subs.groups.length > 0 && <><p className={HEADING}>Only some · by {subs.groupField?.name.toLowerCase()}</p>{subs.groups.map((i) => pick(i, true))}</>}
        </div>
      </div>
    );
  }

  const searchBox = (
    <div className="relative">
      <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
      <input autoFocus={autoFocus} value={query} onChange={(e) => { setQuery(e.target.value); setPages(1); }} placeholder={placeholder} aria-label={placeholder}
        className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-8 pr-3 text-sm text-slate-900 placeholder-slate-400 focus:border-zeno-teal focus:outline-none focus:ring-2 focus:ring-zeno-teal/20" />
    </div>
  );
  const more = result.hasMore && <button type="button" onClick={() => setPages((n) => n + 1)} className="w-full border-t border-slate-100 px-3 py-2 text-left text-xs font-medium text-zeno-teal hover:bg-slate-50">Show more</button>;

  // ── Nothing typed: the KPI categories, then a way into all the data ────────
  if (browsing && level.at === "top") {
    const cats = kpiCategories(registry, me.canViewRecord);
    return (
      <div>
        {searchBox}
        <div className={LIST}>
          {cats.map((c) => open(c.name, c.name, `${c.count} KPI${c.count > 1 ? "s" : ""}`, { at: "category", category: c.name }))}
          <div className="border-t border-slate-100">{open("all-data", "Browse all data", "Records", { at: "records" }, <Database className="h-3.5 w-3.5 text-slate-400" />)}</div>
        </div>
      </div>
    );
  }

  // ── Nothing typed, all data: the records A to Z ────────────────────────────
  if (browsing) {
    return (
      <div>
        {only ? searchBox : crumb({ at: "top" }, "All categories", "All data")}
        <div className={LIST}>
          {result.items.map((item) => record(item, { at: "records" }))}
          {more}
        </div>
      </div>
    );
  }

  // ── Typed: everything that matches, grouped ────────────────────────────────
  return (
    <div>
      {searchBox}
      <div className={LIST}>
        {SECTIONS.map(([kind, heading]) => {
          const items = result.items.filter((i) => i.kind === kind);
          if (!items.length) return null;
          return (
            <div key={kind}>
              {!only && <p className={HEADING}>{heading}</p>}
              {items.map((item) => (kind === "record" ? record(item, level) : pick(item)))}
            </div>
          );
        })}
        {!result.items.length && <p className="px-3 py-3 text-xs text-slate-500">Nothing matches “{query.trim()}”.</p>}
        {more}
      </div>
    </div>
  );
}
