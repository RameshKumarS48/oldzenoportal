"use client";

import { useState } from "react";
import { Pencil } from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { toast } from "@/store/toast";
import { FIELD, LABEL, DialogHeading, SelectField, roleOptions } from "@/components/users/InviteUserModal";
import { PermissionMatrix } from "@/components/users/PermissionMatrix";
import { useTenantOptions } from "@/lib/tenants";
import { useUsersStore } from "@/store/users";
import { usePartnersStore } from "@/store/partners";
import { ROLE_LABELS, INTERNAL_TENANT } from "@/lib/mock/users";
import type { AppUser, UserRole, UserStatus } from "@/lib/mock/users";
import { effectivePermissions, isPartnerRoleKey, roleDefaults, type Permission } from "@/lib/access-model";
import { primaryOf } from "@/lib/users/rules";
import { useActorUser } from "@/lib/users/actor";

/**
 * Edit a user: name, role, tenant, status and their feature permissions.
 * Everything is checked by the User Management rules on save (store.editUserAs),
 * so a refused change says why and nothing is half-saved.
 */
export function EditUserModal({ user, onClose }: { user: AppUser | null; onClose: () => void }) {
  if (!user) return null;
  // Mounted fresh for each user, so the fields start from that user.
  return <EditUserForm key={user.id} user={user} onClose={onClose} />;
}

function EditUserForm({ user, onClose }: { user: AppUser; onClose: () => void }) {
  const editUserAs = useUsersStore((s) => s.editUserAs);
  const partners = usePartnersStore((s) => s.partners);
  const actor = useActorUser();
  const partnerActor = isPartnerRoleKey(actor?.role);
  const allTenants = useTenantOptions();
  const tenants = partnerActor ? allTenants.filter((t) => t.id === actor?.partnerId) : allTenants;

  const [name, setName] = useState(user.name);
  const [role, setRole] = useState<UserRole>(user.role);
  const [partnerId, setPartnerId] = useState(user.partnerId ?? INTERNAL_TENANT);
  const [status, setStatus] = useState<UserStatus>(user.status);
  const [perms, setPerms] = useState<Permission[]>(() => effectivePermissions(user));
  const [error, setError] = useState("");

  if (!actor) return null;
  const before = effectivePermissions(user);
  const primary = primaryOf(user, partners);
  const options = Array.from(new Set([user.role, ...roleOptions(actor.role)]));

  const changeRole = (r: UserRole) => {
    setRole(r);
    // A new role starts from its defaults; the admin can tick from there.
    setPerms(roleDefaults(r));
    if (!partnerActor) setPartnerId(isPartnerRoleKey(r) ? (isPartnerRoleKey(user.role) ? user.partnerId ?? "" : "") : INTERNAL_TENANT);
    setError("");
  };

  const handleSave = () => {
    const err = editUserAs(actor, user.id, {
      name: name.trim(), role, partnerId, status,
      ...(role === "zeno_super_admin" ? { permissions: undefined } : { permissions: perms }),
    });
    if (err) return setError(err);
    toast.success("Changes saved", `${name.trim()}: ${ROLE_LABELS[role]}, ${status}.`);
    onClose();
  };

  return (
    <Modal
      open
      onClose={onClose}
      className="bg-[#EDF0F1] max-w-2xl"
      title={<DialogHeading icon={Pencil} tint="bg-[#DEEBFA] text-[#2F7DD1]">Edit User</DialogHeading>}
    >
      <div className="space-y-5">
        {primary && (
          <p className="rounded-lg bg-sky-50 px-3 py-2 text-xs text-sky-800">
            {user.name} is <strong>{primary.name}</strong>&apos;s primary admin: they can&apos;t be deleted, deactivated, re-roled or lose User Management. Change the main contact on the Partners page to move this role.
          </p>
        )}
        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className={LABEL} htmlFor="edit-name">Full Name</label>
            <input id="edit-name" className={FIELD} value={name} onChange={(e) => { setName(e.target.value); setError(""); }} />
          </div>
          <div>
            <label className={LABEL} htmlFor="edit-email">Email Address</label>
            <input id="edit-email" value={user.email} readOnly disabled className={`${FIELD} bg-slate-100 text-slate-400 cursor-not-allowed`} />
          </div>
        </div>

        <div className="grid grid-cols-3 gap-4">
          <SelectField label="Role" value={role} onChange={(v) => changeRole(v as UserRole)}>
            {options.map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}
          </SelectField>
          {partnerActor ? (
            <div><p className={LABEL}>Organisation</p><p className="py-3 text-sm text-slate-700">{tenants[0]?.label ?? "–"}</p></div>
          ) : (
            <SelectField label="Tenant" value={partnerId} onChange={(v) => { setPartnerId(v); setError(""); }} placeholder="Select Tenant">
              {tenants.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
            </SelectField>
          )}
          <SelectField label="Status" value={status} onChange={(v) => { setStatus(v as UserStatus); setError(""); }}>
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
          </SelectField>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <p className={LABEL + " mb-0"}>Feature permissions</p>
            {role !== "zeno_super_admin" && (
              <button type="button" onClick={() => { setPerms(roleDefaults(role)); setError(""); }} className="text-xs font-semibold text-zeno-teal hover:underline">
                Reset to role defaults
              </button>
            )}
          </div>
          <PermissionMatrix role={role} value={perms} onChange={(p) => { setPerms(p); setError(""); }} granter={actor} prev={before} />
        </div>

        {error && <p role="alert" className="text-sm text-red-600">{error}</p>}

        <div className="flex items-center justify-end gap-3 pt-1">
          <button onClick={onClose} className="rounded-lg border border-slate-300 bg-white px-5 py-3 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50">
            Cancel
          </button>
          <button onClick={handleSave} className="rounded-lg bg-[#E0491F] px-8 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#C4340A]">
            Save Changes
          </button>
        </div>
      </div>
    </Modal>
  );
}

