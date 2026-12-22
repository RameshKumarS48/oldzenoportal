"use client";

import { useId } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { alertContext } from "@/lib/orphan-batteries/return-link";
import { cn } from "@/lib/utils";

/**
 * "← Back to alert OB-000123", on the line above a detail page's breadcrumb
 * when the page was opened from an orphan battery alert's Trail. It isn't a
 * breadcrumb item, so it sits outside the breadcrumb's nav, before it in the
 * Tab order. Nothing otherwise, so no gap is left behind. Its visible text is
 * its name; a visually hidden "Orphan battery alert" describes it.
 */
export function ReturnToAlertLink() {
  const ctx = alertContext(useSearchParams());
  const descriptionId = useId();
  if (!ctx) return null;
  return (
    <>
      <Link
        href={ctx.backHref}
        aria-describedby={descriptionId}
        // A ghost button: no underline or fill at rest, a teal tint on hover, a step darker while
        // pressed. The negative margin matches the padding, so the text lines up with the breadcrumb.
        className={cn(
          "-ml-2.5 inline-flex min-h-8 items-center gap-1 rounded-lg px-2.5 py-1.5 text-sm font-medium no-underline",
          "text-zeno-teal dark:text-(--sidebar-text)",
          "hover:bg-zeno-teal/5 active:bg-zeno-teal/10 dark:hover:bg-(--sidebar-text)/10 dark:active:bg-(--sidebar-text)/20",
          "transition-colors motion-reduce:transition-none",
          "focus:outline-none focus-visible:ring-2 focus-visible:ring-zeno-teal/40"
        )}
      >
        <ArrowLeft className="w-3.5 h-3.5" aria-hidden />
        Back to alert {ctx.alertId}
      </Link>
      {/* Positioned out of the flow (sr-only), so it adds no gap to the header. */}
      <span id={descriptionId} className="sr-only">Orphan battery alert</span>
    </>
  );
}
