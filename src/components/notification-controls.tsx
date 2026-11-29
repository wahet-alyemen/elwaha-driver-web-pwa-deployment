"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCheck, Volume2, VolumeX } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { Locale } from "@/i18n";
import { t } from "@/i18n";
import { markAllNotificationsReadAction } from "@/lib/notifications/actions";

const MUTE_KEY = "waha-driver-muted";

// Foreground reminder mute. Same key the <Notifier/> reads before every
// sound — no sync needed, it re-reads localStorage on each alert.
export function MuteToggle({ locale }: { locale: Locale }) {
  const [muted, setMuted] = useState(false);
  useEffect(() => {
    try {
      setMuted(window.localStorage.getItem(MUTE_KEY) === "1");
    } catch {
      // Storage unavailable — stay unmuted.
    }
  }, []);
  const toggle = () => {
    const next = !muted;
    setMuted(next);
    try {
      window.localStorage.setItem(MUTE_KEY, next ? "1" : "0");
    } catch {
      // Storage unavailable — toggle is session-only.
    }
  };
  return (
    <Button variant="ghost" size="sm" onClick={toggle} aria-pressed={muted}>
      {muted ? (
        <VolumeX className="size-4" aria-hidden />
      ) : (
        <Volume2 className="size-4" aria-hidden />
      )}
      {t(locale, muted ? "notifications.unmute" : "notifications.mute")}
    </Button>
  );
}

export function MarkAllReadButton({ locale }: { locale: Locale }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  return (
    <Button
      variant="ghost"
      size="sm"
      disabled={busy}
      onClick={() => {
        setBusy(true);
        void markAllNotificationsReadAction()
          .catch(() => {})
          .finally(() => {
            setBusy(false);
            router.refresh();
          });
      }}
    >
      <CheckCheck className="size-4" aria-hidden />
      {t(locale, "notifications.markAllRead")}
    </Button>
  );
}
