"use client";

/**
 * The one search box: records, their number fields and named metrics, paged.
 * On a card, records are the main categories: choosing one opens its
 * sub-categories (all of them, what to measure, and its own groups).
 */
import { useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, Search } from "lucide-react";
import { searchRegistry, subCategories, type SearchItem } from "@/lib/dashboards/search";
import { cn } from "@/lib/utils";
import { useRegistry, type Me } from "../api";

const SECTIONS: [SearchItem["kind"], string][] = [["record", "Records"], ["number", "Numbers"], ["metric", "Metrics"]];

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
  // The main category whose sub-categories are showing (cards only).
  const [category, setCategory] = useState<string | null>(null);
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

  const subs = category ? subCategories(registry, category) : null;
  const row = (item: SearchItem, indent = false) => (
    <button key={item.key} type="button" onClick={() => onPick(item)} className={cn("flex w-full items-baseline justify-between gap-3 py-1.5 pr-3 text-left hover:bg-slate-50 focus:bg-slate-50 focus:outline-none", indent ? "pl-5" : "pl-3")}>
      <span className="truncate text-sm text-slate-800">{item.label}</span>
      <span className="shrink-0 text-[11px] text-slate-400">{item.sub}</span>
    </button>
  );
  const heading = (text: string) => <p className="sticky top-0 bg-slate-50 px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">{text}</p>;

  if (subs) {
    const name = registry.records.find((r) => r.id === category)?.name ?? "";
    return (
      <div>
        <div className="flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-1.5 py-1.5">
          <button type="button" autoFocus onClick={() => setCategory(null)} aria-label="Back to all categories" className="inline-flex items-center gap-0.5 rounded px-1 py-0.5 text-xs font-medium text-zeno-teal hover:bg-slate-50">
            <ChevronLeft className="h-3.5 w-3.5" /> All categories
          </button>
          <span className="text-slate-300">/</span>
          <span className="truncate text-sm font-medium text-slate-800">{name}</span>
        </div>
        <div className="mt-2 max-h-[46vh] overflow-auto rounded-lg border border-slate-200">
          {row(subs.all)}
          {subs.measures.length > 0 && <>{heading("Measure")}{subs.measures.map((i) => row(i, true))}</>}
          {subs.groups.length > 0 && <>{heading(`Only some · by ${subs.groupField?.name.toLowerCase()}`)}{subs.groups.map((i) => row(i, true))}</>}
        </div>
      </div>
    );
  }

  /** On a card, a record opens its sub-categories; elsewhere it's picked straight away. */
  const choose = (item: SearchItem) => (item.kind === "record" && !only ? setCategory(item.measure.record) : onPick(item));

  return (
    <div>
      <div className="relative">
        <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
        <input autoFocus={autoFocus} value={query} onChange={(e) => { setQuery(e.target.value); setPages(1); }} placeholder={placeholder} aria-label={placeholder}
          className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-8 pr-3 text-sm text-slate-900 placeholder-slate-400 focus:border-zeno-teal focus:outline-none focus:ring-2 focus:ring-zeno-teal/20" />
      </div>
      <div className="mt-2 max-h-[46vh] overflow-auto rounded-lg border border-slate-200">
        {SECTIONS.map(([kind, heading]) => {
          const items = result.items.filter((i) => i.kind === kind);
          if (!items.length) return null;
          return (
            <div key={kind}>
              {(query.trim() !== "" && !only) && <p className="sticky top-0 bg-slate-50 px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">{heading}</p>}
              {items.map((item) => (
                <button key={item.key} type="button" onClick={() => choose(item)} className={cn("flex w-full items-center justify-between gap-3 px-3 py-1.5 text-left hover:bg-slate-50 focus:bg-slate-50 focus:outline-none")}>
                  <span className="truncate text-sm text-slate-800">{item.label}</span>
                  {!only && (
                    <span className="flex shrink-0 items-center gap-1 text-[11px] text-slate-400">
                      {item.sub}
                      {kind === "record" && <ChevronRight className="h-3.5 w-3.5 text-slate-300" />}
                    </span>
                  )}
                </button>
              ))}
            </div>
          );
        })}
        {!result.items.length && <p className="px-3 py-3 text-xs text-slate-500">Nothing matches “{query.trim()}”.</p>}
        {result.hasMore && <button type="button" onClick={() => setPages((n) => n + 1)} className="w-full border-t border-slate-100 px-3 py-2 text-left text-xs font-medium text-zeno-teal hover:bg-slate-50">Show more</button>}
      </div>
    </div>
  );
}
