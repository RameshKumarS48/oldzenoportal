"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowRight, ChevronDown, ChevronUp } from "lucide-react";

/**
 * The review tables' audit trail, as Swap Transactions' Tampering Alerts first
 * drew it: a "Trail" toggle at the end of a row's Actions, the panel it opens
 * under the row, and the outlined links to other pages inside that panel.
 */

/** Anything in a row with its own click: it never also toggles the row. */
const OWN_CLICK = "a, button, input, select, textarea, label, summary, [role='button'], [role='link']";

/** Rows whose last single click toggled them, so a double-click's second click can undo it. */
const toggledBySingleClick = new WeakSet<Element>();

/**
 * A row's onClick that opens and closes its trail, as a convenience for the
 * pointer only: the Trail button stays the keyboard and screen reader control,
 * so the row gets no role or tab stop. It only toggles, never navigates, and
 * leaves alone:
 * - a click on a button or link inside the row;
 * - the click that ends a text selection (dragging across a serial or IMEI to copy it);
 * - a double-click, which selects a word: its first click toggles, its second
 *   undoes that, so the row ends as it started. Later clicks of a triple-click
 *   do nothing.
 */
export function trailRowClick(toggle: () => void) {
  return (e: React.MouseEvent<HTMLElement>) => {
    const row = e.currentTarget;
    const own = (e.target as Element).closest(OWN_CLICK);
    if (own && row.contains(own)) return;
    if (e.detail === 2) {
      if (toggledBySingleClick.delete(row)) toggle();
      return;
    }
    if (e.detail > 2) return;
    toggledBySingleClick.delete(row);
    const selection = window.getSelection();
    if (selection && !selection.isCollapsed && selection.toString().trim() !== "") return;
    toggledBySingleClick.add(row);
    toggle();
  };
}

/** The panel's element id for a row, for the toggle's aria-controls. */
export const trailPanelId = (rowId: string) => `audit-trail-${rowId.replace(/\s+/g, "-")}`;

/** "⌄ Trail": opens and closes the row's audit trail panel. */
export function TrailToggle({
  expanded, controls, onClick,
}: {
  expanded: boolean;
  /** The panel's id (trailPanelId). */
  controls: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-expanded={expanded}
      aria-controls={controls}
      className="flex items-center gap-1 px-2 py-1 rounded text-[10px] font-semibold text-slate-500 hover:bg-slate-100 transition-colors"
    >
      {expanded ? <ChevronUp className="w-3 h-3" aria-hidden /> : <ChevronDown className="w-3 h-3" aria-hidden />}
      Trail
    </button>
  );
}

/** The panel under an expanded row: its heading ("Audit Trail" unless named), the events, then any links. */
export function AuditTrailPanel({
  id, title = "Audit Trail", children, actions,
}: {
  id: string;
  /** The panel's heading, shown in capitals. */
  title?: string;
  children: ReactNode;
  /** Navigation shown under the events (TrailLinkButton). */
  actions?: ReactNode;
}) {
  return (
    <div id={id} className="px-6 py-4 bg-slate-50 border-t border-slate-100">
      <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-3">{title}</p>
      {children}
      {actions && <div className="mt-3">{actions}</div>}
    </div>
  );
}

/**
 * An outlined link styled as a button ("View in Swap Audit →"). A real link, so
 * Ctrl/Cmd-click opens a new tab. Its visible text is its name; describedBy can
 * point at the cell holding what it opens (a serial, a BS code).
 */
export function TrailLinkButton({
  href, children, describedBy,
}: {
  href: string;
  children: ReactNode;
  /** The id of the element describing what the link opens. */
  describedBy?: string;
}) {
  return (
    <Link
      href={href}
      aria-describedby={describedBy}
      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 transition-colors"
    >
      {children} <ArrowRight className="w-3 h-3" />
    </Link>
  );
}
