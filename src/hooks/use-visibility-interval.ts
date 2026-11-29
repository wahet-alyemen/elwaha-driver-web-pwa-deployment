"use client";

import { useEffect, useRef } from "react";

// One visibility-aware timer mechanism for the whole PWA. Runs the callback
// on mount, every intervalMs while the tab is visible, and on every return
// (visibilitychange to visible, window focus, back online). Parks the timer
// while hidden — no background work, no duplicated listeners per feature.
// Session keep-alive (9 min) and notification pulse (10 s) both ride this.
export function useVisibilityInterval(
  callback: () => void,
  intervalMs: number,
  enabled = true,
) {
  const latest = useRef(callback);
  latest.current = callback;

  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    const run = () => {
      if (alive) latest.current();
    };
    run();
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") run();
    }, intervalMs);
    const onReturn = () => {
      if (document.visibilityState === "visible") run();
    };
    document.addEventListener("visibilitychange", onReturn);
    window.addEventListener("focus", onReturn);
    window.addEventListener("online", onReturn);
    return () => {
      alive = false;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onReturn);
      window.removeEventListener("focus", onReturn);
      window.removeEventListener("online", onReturn);
    };
  }, [intervalMs, enabled]);
}
