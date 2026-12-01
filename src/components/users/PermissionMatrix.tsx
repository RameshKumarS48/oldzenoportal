"use client";

import { cn } from "@/lib/utils";
import {
  ACCESS_MODULES, MODULE_LABELS, PARTNER_FEATURES, grantable, isPartnerRoleKey, isViewerRole, levelIn, normalise, roleDefaults,
  type AccessModule, type Holder, type Permission,
} from "@/lib/access-model";
import type { UserRole } from "@/lib/mock/users";

/**
 * Per-feature Read / Write ticks for one user. Prefilled from the role's
 * defaults; the admin adds or removes features without changing the role.
 * Write implies Read. A tick the granter doesn't hold themselves (or that a
 * partner user can't have) is locked at its current value.
 */
export function PermissionMatrix({ role, value, onChange, granter, prev = [] }: {
  role: UserRole;
  value: Permission[];
  onChange: (next: Permission[]) => void;
  granter: Holder;
  /** The user's permissions before this edit: locked ticks keep these. */
  prev?: Permission[];
}) {
  const superAdmin = role === "zeno_super_admin";
  const partner = isPartnerRoleKey(role);
  const viewer = isViewerRole(role);
  const can = grantable(granter, role);
  const defaults = roleDefaults(role);
  const modules = ACCESS_MODULES.filter((m) => !partner || PARTNER_FEATURES.some((p) => p.startsWith(m + "_")));
  const has = (p: Permission) => superAdmin || value.includes(p);
  const allowedForRole = (p: Permission) => (!partner || PARTNER_FEATURES.includes(p)) && (!viewer || p.endsWith("_ro"));
  const editable = (p: Permission) => !superAdmin && allowedForRole(p) && (can.has(p) || false);

  const toggle = (m: AccessModule, kind: "ro" | "rw", on: boolean) => {
    const ro = `${m}_ro` as Permission, rw = `${m}_rw` as Permission;
    let next = value.filter((p) => p !== ro && p !== rw);
    const curRo = value.includes(ro), curRw = value.includes(rw);
    if (kind === "rw") next = on ? [...next, ro, rw] : [...next, ...(curRo ? [ro] : [])];
    else next = on ? [...next, ro, ...(curRw ? [rw] : [])] : next; // unticking Read unticks Write
    onChange(normalise(next));
  };

  const lockedHint = (p: Permission) =>
    viewer && p.endsWith("_rw") ? "Viewers can only read." : !allowedForRole(p) ? "Partner users can't have this." : superAdmin ? "Super Admin has full access." : prev.includes(p) !== value.includes(p) ? "" : "You can't grant more than you have.";

  return (
    <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
      <table className="w-full text-sm">
        <thead className="border-b border-slate-100 bg-slate-50/70">
          <tr>
            <th className="px-4 py-2.5 text-left text-[11px] font-semibold uppercase tracking-wider text-slate-400">Feature</th>
            <th className="w-20 px-2 py-2.5 text-center text-[11px] font-semibold uppercase tracking-wider text-slate-400">Read</th>
            <th className="w-20 px-2 py-2.5 text-center text-[11px] font-semibold uppercase tracking-wider text-slate-400">Write</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {modules.map((m) => {
            const ro = `${m}_ro` as Permission, rw = `${m}_rw` as Permission;
            const def = levelIn(defaults, m);
            return (
              <tr key={m}>
                <td className="px-4 py-2.5 text-slate-700">
                  {MODULE_LABELS[m]}
                  {def !== "none" && !superAdmin && (
                    <span className="ml-2 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-500">Role default: {def === "read_write" ? "Read + Write" : "Read"}</span>
                  )}
                </td>
                {([["ro", ro], ["rw", rw]] as const).map(([kind, p]) => {
                  const ok = editable(p) && (kind === "ro" ? !value.includes(rw) || editable(rw) : true);
                  return (
                    <td key={kind} className="px-2 py-2.5 text-center">
                      <input
                        type="checkbox"
                        aria-label={`${MODULE_LABELS[m]} ${kind === "ro" ? "Read" : "Write"}`}
                        checked={has(p)}
                        disabled={!ok}
                        title={ok ? undefined : lockedHint(p) || undefined}
                        onChange={(e) => toggle(m, kind, e.target.checked)}
                        className={cn("h-4 w-4 accent-[#003B49]", ok ? "cursor-pointer" : "cursor-not-allowed opacity-50")}
                      />
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="border-t border-slate-100 px-4 py-2 text-[11px] text-slate-400">
        {superAdmin ? "Super Admin always has full access." : viewer ? "Viewers can only read. Greyed ticks are beyond what you can grant." : "Write includes Read. Greyed ticks are beyond what you can grant."}
      </p>
    </div>
  );
}
