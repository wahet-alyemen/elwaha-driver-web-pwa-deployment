"use client";

import { useCallback } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useVisibilityInterval } from "@/hooks/use-visibility-interval";
import { pingSessionAction } from "@/lib/delivery/actions";

// PWA session keeper: keeps the httpOnly-cookie session warm while the
// installed app sits open/idle. Access tokens live 15 min — this pings every
// 9 min plus on visibility/focus/online, so the edge proxy rotates BEFORE
// expiry instead of the next tap paying for a cold rotation (or losing it).
// Silent: no UI, no token in JS. Only routes to login on genuine expiry.
// Timing rides useVisibilityInterval — the same mechanism as the
// notification pulse, one listener set for the whole app.
const PING_INTERVAL_MS = 9 * 60 * 1000;

export function SessionKeeper() {
  const router = useRouter();
  const pathname = usePathname();

  const ping = useCallback(async () => {
    try {
      const res = await pingSessionAction();
      if (res === "expired") router.push("/login?reason=expired");
      // "unreachable" → stay silent; OfflineBanner already covers it and
      // the next ping retries the rotation.
    } catch {
      // Never crash the app from a background keep-alive.
    }
  }, [router]);

  useVisibilityInterval(
    () => void ping(),
    PING_INTERVAL_MS,
    pathname !== "/login",
  );

  return null;
}
