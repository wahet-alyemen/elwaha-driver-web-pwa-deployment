"use client";

import { useSyncExternalStore } from "react";
import { WifiOff } from "lucide-react";
import { Typography } from "@/components/ui/typography";
import type { Locale } from "@/i18n";
import { t } from "@/i18n";

function subscribe(callback: () => void) {
  window.addEventListener("offline", callback);
  window.addEventListener("online", callback);
  return () => {
    window.removeEventListener("offline", callback);
    window.removeEventListener("online", callback);
  };
}

function getSnapshot() {
  return navigator.onLine;
}

// Thin offline banner under the header: tells non-technical drivers the
// connection dropped *before* they tap anything. No caching, no service
// worker — the typed BACKEND_UNREACHABLE errors stay the tap-level fallback.
export function OfflineBanner({ locale }: { locale: Locale }) {
  const online = useSyncExternalStore(subscribe, getSnapshot, () => true);

  if (online) return null;

  return (
    <div
      role="status"
      className="mx-auto flex w-full max-w-xl items-center justify-center gap-2 bg-warning px-4 py-2"
    >
      <WifiOff className="size-4 shrink-0 text-warning-foreground" aria-hidden />
      <Typography variant="caption" className="font-semibold text-warning-foreground">
        {t(locale, "common.offline")}
      </Typography>
    </div>
  );
}
