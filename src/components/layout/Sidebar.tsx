"use client";

import { useMemo, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  ChevronLeft, ChevronRight, Grid3X3, BatteryCharging, ScanLine, ArrowLeftRight, ScanSearch, Wallet, Tags, Users, LogOut, PlugZap, LayoutDashboard, Building2, Bike, BatteryPlus,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { useAccess } from "@/lib/access";
import type { AccessModule } from "@/lib/access";
import { useAuthStore } from "@/store/auth";

type Leaf = { href: string; label: string; icon: LucideIcon; module?: AccessModule };
type Entry =
  | { kind: "link"; leaf: Leaf }
  | { kind: "section"; id: string; label: string; icon: LucideIcon; items: Leaf[] }
  | { kind: "divider" }
  | { kind: "heading"; label: string };

/**
 * The Portal's sidebar, laid out like the zeno1 dashboard's: top-level links,
 * sections that open and close with their pages under them, dividers between
 * groups and small headings. Each page is still gated by the module that
 * governs it; Swap Audit is the session-level view behind Swap Transactions,
 * so it shares `swap_info`.
 */
const NAV: Entry[] = [
  { kind: "link", leaf: { href: "/dashboards", label: "Dashboards", icon: LayoutDashboard, module: "dashboards" } },
  { kind: "divider" },
  {
    kind: "section", id: "fleet", label: "Fleet", icon: Bike, items: [
      { href: "/vehicle-tracking", label: "Vehicle Tracking", icon: Grid3X3, module: "vehicle" },
      { href: "/battery-tracking", label: "Battery Tracking", icon: BatteryCharging, module: "vehicle" },
    ],
  },
  {
    kind: "section", id: "provisioning", label: "Provisioning", icon: ScanLine, items: [
      { href: "/scanner-provisioning", label: "Scanner Provisioning Flow", icon: ScanLine, module: "scanner" },
      { href: "/battery-provisioning", label: "Battery Provisioning", icon: BatteryPlus, module: "batteries" },
    ],
  },
  {
    kind: "section", id: "transactions", label: "Transactions", icon: ArrowLeftRight, items: [
      { href: "/swap-transactions", label: "Swap Transactions", icon: ArrowLeftRight, module: "swap_info" },
      { href: "/swap-audit", label: "Swap Audit", icon: ScanSearch, module: "swap_info" },
      { href: "/wallet-transactions", label: "Wallet Transactions", icon: Wallet, module: "wallet_info" },
    ],
  },
  {
    kind: "section", id: "network", label: "Network", icon: PlugZap, items: [
      { href: "/zeno-charging", label: "Zeno Charging Network", icon: PlugZap, module: "charging" },
      { href: "/swap-station-pricing", label: "Swap Station Pricing", icon: Tags, module: "pricing" },
    ],
  },
  { kind: "link", leaf: { href: "/partners", label: "Partners", icon: Building2, module: "partners" } },
  { kind: "divider" },
  { kind: "heading", label: "Admin" },
  { kind: "link", leaf: { href: "/users", label: "User Management", icon: Users, module: "user_management" } },
];

/** Only what this person can open: empty sections go, and so do headings and dividers with nothing after them. */
function visibleNav(canView: (m: AccessModule) => boolean): Entry[] {
  const ok = (l: Leaf) => !l.module || canView(l.module);
  const kept: Entry[] = [];
  for (const e of NAV) {
    if (e.kind === "link") { if (ok(e.leaf)) kept.push(e); continue; }
    if (e.kind === "section") { const items = e.items.filter(ok); if (items.length) kept.push({ ...e, items }); continue; }
    kept.push(e);
  }
  // A heading or divider only stays when a page follows it before the next divider.
  return kept.filter((e, i) => {
    if (e.kind !== "divider" && e.kind !== "heading") return true;
    const next = kept.slice(i + 1).find((x) => x.kind !== "heading");
    if (!next || next.kind === "divider") return false;
    return e.kind === "heading" || kept.slice(0, i).some((x) => x.kind === "link" || x.kind === "section");
  });
}

// ── Open sections, remembered per browser ────────────────────────────────────

const OPEN_KEY = "zeno-sidebar-open";
const OPEN_EVENT = "zeno-sidebar-open";

function readOpen(): string {
  try { return localStorage.getItem(OPEN_KEY) ?? "{}"; } catch { return "{}"; }
}
function subscribeOpen(cb: () => void) {
  window.addEventListener(OPEN_EVENT, cb);
  window.addEventListener("storage", cb);
  return () => { window.removeEventListener(OPEN_EVENT, cb); window.removeEventListener("storage", cb); };
}
function writeOpen(next: Record<string, boolean>) {
  try { localStorage.setItem(OPEN_KEY, JSON.stringify(next)); } catch { /* private window: just not remembered */ }
  window.dispatchEvent(new Event(OPEN_EVENT));
}

const isActive = (pathname: string, href: string) => pathname === href || pathname.startsWith(href + "/");
const display = { fontFamily: "var(--font-display)" };

export function Sidebar() {
  const pathname = usePathname();
  const router = useRouter();
  const [collapsed, setCollapsed] = useState(false);
  const { canView } = useAccess();
  const logout = useAuthStore((s) => s.logout);

  const nav = visibleNav(canView);

  // A section you've opened or closed stays that way; one you haven't touched is open while you're on one of its pages.
  const openRaw = useSyncExternalStore(subscribeOpen, readOpen, () => "{}");
  const overrides = useMemo<Record<string, boolean>>(() => { try { return JSON.parse(openRaw); } catch { return {}; } }, [openRaw]);
  const sectionActive = (items: Leaf[]) => items.some((l) => isActive(pathname, l.href));
  const isOpen = (id: string, items: Leaf[]) => overrides[id] ?? sectionActive(items);
  const toggle = (id: string, items: Leaf[]) => writeOpen({ ...overrides, [id]: !isOpen(id, items) });

  const handleLogout = () => {
    logout();
    router.push("/login");
  };

  return (
    <aside
      className={cn(
        "flex flex-col shrink-0 bg-zeno-teal text-white transition-all duration-200",
        collapsed ? "w-[60px]" : "w-56"
      )}
    >
      {/* Logo + collapse toggle */}
      <div className="flex items-center h-14 px-3 border-b border-white/10 shrink-0">
        <div className="flex items-center justify-center w-8 h-8 rounded-lg bg-zeno-red shrink-0">
          <svg viewBox="0 0 24 24" fill="none" className="w-4 h-4 text-white" stroke="currentColor" strokeWidth={2.5}>
            <path d="M6 3L18 12L6 21" />
          </svg>
        </div>
        {!collapsed && (
          <span className="ml-3 font-bold text-white text-base tracking-tight flex-1" style={display}>
            ZENO
          </span>
        )}
        <button
          onClick={() => setCollapsed((v) => !v)}
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          className={cn(
            "p-1 rounded text-white/40 hover:text-white hover:bg-white/10 transition-colors shrink-0",
            collapsed ? "ml-auto mr-auto" : "ml-1"
          )}
        >
          {collapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
        </button>
      </div>

      {/* Nav */}
      <nav aria-label="Main" className="flex-1 py-3 px-2 overflow-y-auto space-y-0.5">
        {collapsed
          ? <CollapsedNav nav={nav} pathname={pathname} />
          : nav.map((e, i) => {
              if (e.kind === "divider") return <div key={`d${i}`} className="my-2 mx-1 border-t border-white/[0.07]" />;
              if (e.kind === "heading") {
                return (
                  <p key={`h${i}`} className="px-3 mb-1 mt-3 text-[9px] font-bold uppercase tracking-[0.12em] text-white/25">
                    {e.label}
                  </p>
                );
              }
              if (e.kind === "link") return <NavLink key={e.leaf.href} leaf={e.leaf} active={isActive(pathname, e.leaf.href)} />;
              const open = isOpen(e.id, e.items);
              const Icon = e.icon;
              return (
                <div key={e.id} className="mb-0.5">
                  <button
                    type="button"
                    onClick={() => toggle(e.id, e.items)}
                    aria-expanded={open}
                    aria-controls={`nav-${e.id}`}
                    className={cn(
                      "w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium transition-colors",
                      sectionActive(e.items) ? "text-white bg-white/10" : "text-white/55 hover:text-white hover:bg-white/[0.07]"
                    )}
                    style={display}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="flex-1 text-left">{e.label}</span>
                    <ChevronRight className={cn("w-3.5 h-3.5 text-white/25 transition-transform duration-150", open && "rotate-90")} />
                  </button>
                  {open && (
                    <div id={`nav-${e.id}`} className="ml-5 mt-0.5 pl-3 border-l border-white/[0.08] space-y-0.5">
                      {e.items.map((l) => <SubLink key={l.href} leaf={l} active={isActive(pathname, l.href)} />)}
                    </div>
                  )}
                </div>
              );
            })}
      </nav>

      {/* Logout */}
      <div className="px-2 pb-4 pt-2 border-t border-white/10 shrink-0">
        <button
          onClick={handleLogout}
          className={cn(
            "w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium text-white/55 hover:text-white hover:bg-white/[0.07] transition-colors",
            collapsed && "justify-center px-2"
          )}
          style={display}
          title={collapsed ? "Logout" : undefined}
        >
          <LogOut className="w-4 h-4 shrink-0" />
          {!collapsed && "Logout"}
        </button>
      </div>
    </aside>
  );
}

/** A top-level page: Dashboards, Partners, User Management. */
function NavLink({ leaf, active }: { leaf: Leaf; active: boolean }) {
  const Icon = leaf.icon;
  return (
    <Link
      href={leaf.href}
      aria-current={active ? "page" : undefined}
      className={cn(
        "relative flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium transition-colors",
        active ? "bg-white/10 text-white" : "text-white/55 hover:text-white hover:bg-white/[0.07]"
      )}
      style={display}
    >
      {active && <span className="absolute left-0 top-1/2 -translate-y-1/2 w-[3px] h-5 bg-zeno-red rounded-r-full" />}
      <Icon className="w-4 h-4 shrink-0" />
      {leaf.label}
    </Link>
  );
}

/** A page inside a section: smaller, indented under the section's rule. */
function SubLink({ leaf, active }: { leaf: Leaf; active: boolean }) {
  const Icon = leaf.icon;
  return (
    <Link
      href={leaf.href}
      aria-current={active ? "page" : undefined}
      className={cn(
        "relative flex items-center gap-2 px-2 py-[6px] rounded-lg text-[12px] font-medium transition-colors",
        active ? "text-white bg-white/10" : "text-white/45 hover:text-white/85 hover:bg-white/[0.06]"
      )}
      style={display}
    >
      {active && <span className="absolute left-0 top-1/2 -translate-y-1/2 w-[2px] h-3.5 bg-zeno-red rounded-r-full" />}
      <Icon className="w-3.5 h-3.5 shrink-0 opacity-60" />
      {leaf.label}
    </Link>
  );
}

/** The 60px sidebar: every page as an icon (name on hover), a divider between groups so nothing is out of reach. */
function CollapsedNav({ nav, pathname }: { nav: Entry[]; pathname: string }) {
  const out: React.ReactNode[] = [];
  nav.forEach((e, i) => {
    if (e.kind === "heading") return;
    if (e.kind === "divider") { out.push(<div key={`d${i}`} className="my-2 mx-1 border-t border-white/[0.07]" />); return; }
    const leaves = e.kind === "link" ? [e.leaf] : e.items;
    // A faint rule marks where a section's icons start and end.
    const prev = i > 0 ? nav[i - 1] : undefined;
    if (prev && prev.kind !== "divider" && prev.kind !== "heading" && (e.kind === "section" || prev.kind === "section")) {
      out.push(<div key={`s${i}`} className="my-1.5 mx-3 border-t border-white/[0.05]" />);
    }
    for (const l of leaves) {
      const active = isActive(pathname, l.href);
      const Icon = l.icon;
      out.push(
        <Link
          key={l.href}
          href={l.href}
          title={l.label}
          aria-label={l.label}
          aria-current={active ? "page" : undefined}
          className={cn(
            "relative flex items-center justify-center px-2 py-2 rounded-lg transition-colors",
            active ? "bg-white/10 text-white" : "text-white/55 hover:text-white hover:bg-white/[0.07]"
          )}
        >
          {active && <span className="absolute left-0 top-1/2 -translate-y-1/2 w-[3px] h-5 bg-zeno-red rounded-r-full" />}
          <Icon className="w-4 h-4 shrink-0" />
        </Link>
      );
    }
  });
  return <>{out}</>;
}
