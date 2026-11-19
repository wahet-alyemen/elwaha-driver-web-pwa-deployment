"use client";

import { useEffect, useState } from "react";

export type ProofFix =
  | { status: "locating" }
  | { status: "ready"; lat: number; lng: number; accuracy: number }
  | { status: "unavailable" };

const IDLE: ProofFix = { status: "locating" };

// One-shot foreground GPS fix for deliver/fail proof. 10s timeout, no
// watch — keeps battery and JS cost minimal. Forms submit regardless.
export function useProofPosition(enabled: boolean): ProofFix {
  const [fix, setFix] = useState<ProofFix>(IDLE);

  useEffect(() => {
    if (!enabled || typeof navigator === "undefined" || !("geolocation" in navigator))
      return;
    let cancelled = false;
    const onFix = (pos: GeolocationPosition) => {
      if (cancelled) return;
      setFix({
        status: "ready",
        lat: pos.coords.latitude,
        lng: pos.coords.longitude,
        accuracy: Math.round(pos.coords.accuracy),
      });
    };
    const onError = () => {
      if (!cancelled) setFix({ status: "unavailable" });
    };
    const watchId = navigator.geolocation.getCurrentPosition(onFix, onError, {
      enableHighAccuracy: true,
      timeout: 10_000,
      maximumAge: 60_000,
    });
    void watchId;
    const fallback = setTimeout(() => {
      if (!cancelled)
        setFix((f) => (f.status === "locating" ? { status: "unavailable" } : f));
    }, 11_000);
    return () => {
      cancelled = true;
      clearTimeout(fallback);
    };
  }, [enabled]);

  if (
    !enabled ||
    typeof navigator === "undefined" ||
    !("geolocation" in navigator)
  ) {
    return fix.status === "ready" ? fix : { status: "unavailable" };
  }
  return fix;
}
