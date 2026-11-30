"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";
import { ConfirmModal } from "@/components/ui/ConfirmModal";

/**
 * A wide panel that slides over the right of the page, with the list still
 * behind it. Esc, the backdrop or × closes it; if anything is still typed in
 * one of its fields, it asks before throwing that away.
 */
export function SidePanel({ open, title, subtitle, onClose, children, className }: {
  open: boolean;
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  onClose: () => void;
  children: React.ReactNode;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [asking, setAsking] = useState(false);

  // Typed-in text still sitting in an editable field = unsaved work.
  const requestClose = useCallback(() => {
    const fields = ref.current?.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>("input:not([type=checkbox]):not([type=radio]):not([type=date]):not([disabled]):not([readonly]), textarea:not([disabled])");
    const filled = Array.from(fields ?? []).some((f) => f.value.trim() !== "");
    if (filled) setAsking(true);
    else onClose();
  }, [onClose]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape" && !document.querySelector(".fixed.inset-0.z-50")) requestClose(); };
    window.addEventListener("keydown", onKey);
    ref.current?.focus();
    return () => window.removeEventListener("keydown", onKey);
  }, [open, requestClose]);

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-40 flex justify-end">
      <div className="absolute inset-0 bg-black/30 backdrop-blur-[1px]" onClick={requestClose} aria-hidden />
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-label={typeof title === "string" ? title : undefined}
        tabIndex={-1}
        className={cn("relative flex h-full w-full max-w-[780px] flex-col bg-zeno-bg shadow-2xl outline-none", className)}
      >
        <header className="flex shrink-0 items-start justify-between gap-3 border-b border-slate-200 bg-white px-6 py-4">
          <div>
            <h2 className="text-base font-semibold text-slate-800" style={{ fontFamily: "var(--font-display)" }}>{title}</h2>
            {subtitle && <p className="mt-0.5 text-xs text-slate-500">{subtitle}</p>}
          </div>
          <button type="button" onClick={requestClose} aria-label="Close" className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100">
            <X className="h-4 w-4" />
          </button>
        </header>
        <div className="flex-1 space-y-4 overflow-y-auto p-6">{children}</div>
      </div>
      <ConfirmModal open={asking} title="Discard what you've entered?" confirmLabel="Discard" onClose={() => setAsking(false)} onConfirm={() => { setAsking(false); onClose(); }}>
        What you&apos;ve typed in this panel isn&apos;t saved yet.
      </ConfirmModal>
    </div>
  );
}
