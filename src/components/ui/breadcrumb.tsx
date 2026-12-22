import Link from "next/link";
import { cn } from "@/lib/utils";

export type Crumb = {
  label: string;
  /** Only pages with a real route link. Sidebar groups (Fleet, Network) have none. */
  href?: string;
};

/**
 * Where a detail page sits, in the sidebar's own words: "Fleet / Battery
 * Tracking / {serial}". The last item is the page itself, never a link.
 */
export function Breadcrumb({ items, className }: { items: Crumb[]; className?: string }) {
  return (
    <nav aria-label="Breadcrumb" className={className}>
      <ol className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
        {items.map((item, i) => {
          const last = i === items.length - 1;
          return (
            <li key={`${i}-${item.label}`} className="flex items-center gap-1.5 min-w-0">
              {i > 0 && <span aria-hidden className="text-slate-300">/</span>}
              {last ? (
                <span aria-current="page" className="font-medium text-slate-800 truncate">{item.label}</span>
              ) : item.href ? (
                <Link
                  href={item.href}
                  // Quiet navigation: secondary text at rest, primary and underlined on hover. The
                  // vertical padding makes each link's click area 24px tall.
                  className={cn(
                    "inline-block rounded py-1 text-slate-500 no-underline hover:text-slate-800 hover:underline underline-offset-2",
                    "focus:outline-none focus-visible:ring-2 focus-visible:ring-zeno-teal/40"
                  )}
                >
                  {item.label}
                </Link>
              ) : (
                <span>{item.label}</span>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
