"use client";

import { useEffect } from "react";

// Registers /sw.js (served by the sw.js route with the VAPID key injected).
// No UI. Registration failures (private mode, unsupported browser) are
// silent — foreground polling still delivers the same alerts while open.
export function ServiceWorkerRegister() {
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js").catch(() => {
      // Push unavailable; foreground paths keep working.
    });
  }, []);
  return null;
}
