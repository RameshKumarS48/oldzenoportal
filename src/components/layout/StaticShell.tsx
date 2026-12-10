"use client";

/**
 * Draws a record page only in the browser. The static build of a record page
 * is for the placeholder id "_", so rendering it there would flash "not found"
 * before the real id is read from the address bar. See src/lib/static-route.ts.
 */
import { useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";

const subscribe = () => () => {};

export function StaticShell({ children }: { children: React.ReactNode }) {
  const inBrowser = useSyncExternalStore(subscribe, () => true, () => false);
  return inBrowser ? <>{children}</> : null;
}

/** A record id from the URL by position: 0 is the first path segment. */
export function usePathParam(index: number): string {
  const segment = usePathname().split("/").filter(Boolean)[index] ?? "";
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
}
