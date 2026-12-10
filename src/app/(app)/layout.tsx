"use client";

import { useEffect, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { Sidebar } from "@/components/layout/Sidebar";
import { Toaster } from "@/components/ui/Toaster";
import { useThemeStore } from "@/store/theme";
import { useAssetTrackingStore } from "@/store/asset-tracking";

// Signed in = the session cookie set at login. The live site is static files
// with no server in front, so this check runs in the browser.
const hasSession = () => /(?:^|; )zeno-session=[^;]/.test(document.cookie);
const subscribe = () => () => {};

export default function AppLayout({ children }: { children: React.ReactNode }) {
  const theme = useThemeStore((s) => s.theme);
  const router = useRouter();
  // null until we're in the browser and have looked.
  const signedIn = useSyncExternalStore(subscribe, hasSession, () => null);
  useEffect(() => {
    if (signedIn === false) router.replace("/login");
  }, [signedIn, router]);

  // globals.css defines the whole dark palette under `.dark`, but nothing was
  // ever putting that class on the document, so the toggle flipped state and
  // changed nothing. This is the missing half.
  useEffect(() => {
    document.documentElement.classList.toggle("dark", theme === "dark");
  }, [theme]);

  // Bikes changed in Vehicle Provisioning are kept in the browser; load them after the first render.
  useEffect(() => {
    void useAssetTrackingStore.persist.rehydrate();
  }, []);

  if (!signedIn) return <div className="h-screen bg-slate-50" />;

  return (
    <div className="flex h-screen overflow-hidden bg-slate-50">
      <Sidebar />
      <div className="flex-1 flex flex-col overflow-hidden">
        {children}
      </div>
      <Toaster />
    </div>
  );
}
