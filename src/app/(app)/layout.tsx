"use client";

import { useEffect } from "react";
import { Sidebar } from "@/components/layout/Sidebar";
import { Toaster } from "@/components/ui/Toaster";
import { useThemeStore } from "@/store/theme";
import { useAssetTrackingStore } from "@/store/asset-tracking";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  const theme = useThemeStore((s) => s.theme);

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
