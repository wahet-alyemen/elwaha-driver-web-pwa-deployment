"use client";

import { useCallback, useEffect, useRef, useSyncExternalStore } from "react";
import { usePathname, useRouter } from "next/navigation";
import { toast } from "sonner";
import { useVisibilityInterval } from "@/hooks/use-visibility-interval";
import {
  getPulseSnapshot,
  setPulse,
  subscribePulse,
} from "@/lib/notifications/pulse-store";
import {
  getNotificationPulseAction,
  subscribePushAction,
} from "@/lib/notifications/actions";
import type { Locale } from "@/i18n";
import { t } from "@/i18n";

const PULSE_MS = 10_000;
const REMINDER_MS = 60_000;
const SOUND_THROTTLE_MS = 3_000;
const MUTE_KEY = "waha-driver-muted";

// Single foreground notifier for the driver PWA. Owns the only notification
// poll (10 s, visible tabs only): unread badge count + unacknowledged URGENT
// ticket ids (open tickets whose order is READY but not picked up — pickup
// IS the ack; assigned-but-preparing tickets never nag). On change it
// updates the pulse store (bells) and refreshes server data. Sound plays only
// on increase, never on first load, throttled to 3 s; desktop alerts fire only
// when the tab is hidden. A 60 s reminder (sound + vibrate + banner) repeats
// while a READY order stays unacknowledged and stops on pickup.
export function Notifier({ locale }: { locale: Locale }) {
  const router = useRouter();
  const pathname = usePathname();
  const firstLoad = useRef(true);
  const lastPlayedAt = useRef(0);
  const audioUnlocked = useRef(false);
  const enabled = pathname !== "/login";

  const isMuted = useCallback(() => {
    try {
      return window.localStorage.getItem(MUTE_KEY) === "1";
    } catch {
      return false;
    }
  }, []);

  const unlockAudio = useCallback(() => {
    if (audioUnlocked.current) return;
    audioUnlocked.current = true;
    try {
      const audio = new Audio("/sounds/notify.mp3");
      audio.muted = true;
      void audio.play().catch(() => {});
    } catch {
      // Audio unavailable — vibration and banners still work.
    }
  }, []);

  const playSound = useCallback(() => {
    const now = Date.now();
    if (now - lastPlayedAt.current < SOUND_THROTTLE_MS) return;
    lastPlayedAt.current = now;
    try {
      const audio = new Audio("/sounds/notify.mp3");
      void audio.play().catch(() => {});
    } catch {
      // Audio unavailable — vibration and banners still work.
    }
  }, []);

  const vibrate = useCallback((pattern: number | number[]) => {
    try {
      navigator.vibrate?.(pattern);
    } catch {
      // Vibration unsupported — sound and banner still work.
    }
  }, []);

  const poll = useCallback(async () => {
    const pulse = await getNotificationPulseAction().catch(() => null);
    if (!pulse) return; // Auth loss or outage: keep old state, stay silent.
    const prev = getPulseSnapshot();
    const unreadRose = !firstLoad.current && pulse.unread > prev.unread;
    const unackedChanged =
      pulse.unackedIds.length !== prev.unackedIds.length ||
      pulse.unackedIds.some((id, i) => id !== prev.unackedIds[i]);
    setPulse(pulse);
    if (firstLoad.current) {
      firstLoad.current = false;
      return;
    }
    if (unreadRose) {
      if (document.visibilityState === "hidden") {
        // Hidden tab: OS-level alert (permission comes from the subscribe
        // tap). Visible tabs rely on bell + banner + sound instead.
        try {
          if ("Notification" in window && Notification.permission === "granted") {
            new Notification(t(locale, "notifications.newTitle"), {
              body: t(locale, "notifications.newBody"),
              icon: "/icons/icon-192.png",
              tag: "waha-driver-pulse",
            });
          }
        } catch {
          // Notification construction must never break the poll.
        }
      } else if (!isMuted()) {
        playSound();
        vibrate(200);
      }
    }
    if (unreadRose || unackedChanged) router.refresh();
  }, [isMuted, locale, playSound, router, vibrate]);

  const remind = useCallback(() => {
    const { unackedIds } = getPulseSnapshot();
    if (unackedIds.length === 0) return;
    if (!isMuted()) playSound();
    vibrate([200, 100, 200]);
    toast(t(locale, "notifications.reminderTitle"), {
      description: t(locale, "notifications.reminderBody"),
    });
  }, [isMuted, locale, playSound, vibrate]);

  const unackedCount = useSyncExternalStore(
    subscribePulse,
    () => getPulseSnapshot().unackedIds.length,
    () => 0,
  );

  useVisibilityInterval(poll, PULSE_MS, enabled);
  useVisibilityInterval(remind, REMINDER_MS, enabled && unackedCount > 0);

  useEffect(() => {
    window.addEventListener("pointerdown", unlockAudio, { once: true });
    return () => window.removeEventListener("pointerdown", unlockAudio);
  }, [unlockAudio]);

  // Service-worker-initiated rotation: the worker re-subscribed on its own
  // (pushsubscriptionchange, no auth in SW scope) — sync the new endpoint.
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    const onMessage = (event: MessageEvent) => {
      const data = event.data as
        | { type?: string; subscription?: { endpoint?: string; keys?: { p256dh?: string; auth?: string } } }
        | undefined;
      if (data?.type !== "PUSH_SUBSCRIPTION_CHANGED" || !data.subscription?.endpoint) return;
      const { endpoint, keys } = data.subscription;
      if (!keys?.p256dh || !keys?.auth) return;
      void subscribePushAction({ endpoint, p256dh: keys.p256dh, auth: keys.auth }).catch(() => {});
    };
    navigator.serviceWorker.addEventListener("message", onMessage);
    return () => navigator.serviceWorker.removeEventListener("message", onMessage);
  }, []);

  return null;
}
