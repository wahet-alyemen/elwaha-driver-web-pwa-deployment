"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { TrackStateChip } from "@/components/status-chip";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Typography } from "@/components/ui/typography";
import { ErrorAlert } from "@/components/error-alert";
import {
  connectAction,
  pollStatusAction,
  setTrackState,
  stopSharingAction,
} from "@/lib/delivery/actions";
import type { Locale } from "@/i18n";
import { t, tErrorCode } from "@/i18n";

type PollState = "idle" | "waiting" | "live" | "failed";

const FAST_MS = 15_000; // 15s × 2min, then 60s backoff (decision 3, bounded)
const FAST_WINDOW_MS = 2 * 60_000;

const PLAY_STORE = "https://play.google.com/store/apps/details?id=org.owntracks.android";
const APP_STORE = "https://apps.apple.com/us/app/owntracks/id692424691";

// D6 → D7 lifecycle. One primary action at a time: Connect (no config
// yet) or Open OwnTracks (re-fire the known config). Stop is always
// visible while a trip is open, and "new config" covers rotation cases.
// Auto-retries with backoff while a Started ticket is open; a manual or
// trip-auto stop quiets the phone server-side (stopped flag), so the
// poller parks until the driver reconnects.
export function TrackingPoller({
  locale,
  hasStartedTicket,
  hasOpenTicket = false,
}: {
  locale: Locale;
  hasStartedTicket: boolean;
  hasOpenTicket?: boolean;
}) {
  const router = useRouter();
  const [phase, setPhase] = useState<PollState>(hasStartedTicket ? "waiting" : "idle");
  const [lastPing, setLastPing] = useState<string | null>(null);
  const [errorCode, setErrorCode] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);
  const [configUrl, setConfigUrl] = useState<string | null>(null);
  const [stopped, setStopped] = useState(false);
  const sinceRef = useRef<string>(new Date().toISOString());
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!hasStartedTicket || stopped) return;
    let cancelled = false;
    sinceRef.current = new Date().toISOString();
    const run = async () => {
      if (cancelled) return;
      const res = await pollStatusAction(sinceRef.current);
      if (cancelled) return;
      if (res === null) {
        router.push("/login?reason=expired");
        return;
      }
      if (res.lastAcceptedAt) setLastPing(res.lastAcceptedAt);
      if (res.connected) {
        setPhase("live");
        setTrackState(true).catch(() => {});
      } else if (
        Date.now() - new Date(sinceRef.current).getTime() >
        FAST_WINDOW_MS
      ) {
        setPhase("failed");
      }
      const elapsed = Date.now() - new Date(sinceRef.current).getTime();
      timerRef.current = setTimeout(run, elapsed < FAST_WINDOW_MS ? FAST_MS : 60_000);
    };
    const t = setTimeout(run, 2_000);
    return () => {
      cancelled = true;
      clearTimeout(t);
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [hasStartedTicket, stopped, router]);

  async function handleConnect() {
    setBusy(true);
    setErrorCode(undefined);
    try {
      const res = await connectAction();
      if (res.ok && res.configUrl) {
        setConfigUrl(res.configUrl);
        // Fresh baseline: points from before this link must not count.
        sinceRef.current = new Date().toISOString();
        setStopped(false);
        setPhase("waiting");
        window.location.href = res.configUrl;
      } else {
        setErrorCode(res.code);
      }
    } catch {
      setErrorCode("BACKEND_UNREACHABLE");
    } finally {
      setBusy(false);
    }
  }

  async function handleStop() {
    setBusy(true);
    setErrorCode(undefined);
    try {
      const res = await stopSharingAction();
      if (res.ok) {
        setConfigUrl(null);
        // Park the poller: the server flag already quieted the phone, and
        // resuming happens through Connect (re-issue clears the flag).
        setStopped(true);
        setPhase("idle");
        router.refresh();
      } else {
        setErrorCode(res.code);
      }
    } catch {
      setErrorCode("BACKEND_UNREACHABLE");
    } finally {
      setBusy(false);
    }
  }

  const badge =
    phase === "live" ? (
      <TrackStateChip state="LIVE" />
    ) : phase === "failed" ? (
      <TrackStateChip state="LOST" />
    ) : phase === "waiting" ? (
      <TrackStateChip state="STALE" />
    ) : (
      <Badge variant="secondary">OFF</Badge>
    );

  return (
    <div className="flex flex-col gap-4 pb-24">
      <Card>
        <CardContent className="flex flex-col gap-2 pt-4" aria-live="polite">
          <div className="flex items-center justify-between gap-3">
            {badge}
            {lastPing && (
              <Typography variant="caption" dir="ltr">
                {t(locale, "connect.lastPing")}:{" "}
                {new Date(lastPing).toLocaleTimeString(locale === "ar" ? "ar-EG" : "en-GB", {
                  hour: "2-digit",
                  minute: "2-digit",
                })}
              </Typography>
            )}
          </div>
          <Typography variant="body">
            {phase === "live"
              ? t(locale, "connect.stateConnected")
              : phase === "failed"
                ? t(locale, "connect.stateFailed")
                : phase === "waiting"
                  ? t(locale, "connect.stateWaiting")
                  : stopped
                    ? t(locale, "assignments.sharingStopped")
                    : hasOpenTicket
                      ? t(locale, "connect.noWindow")
                      : t(locale, "connect.soon")}
          </Typography>
          {phase !== "idle" && (
            <Typography variant="caption">{t(locale, "connect.checking")}</Typography>
          )}
        </CardContent>
      </Card>

      {errorCode && (
        <ErrorAlert
          error={tErrorCode(locale, errorCode)}
          variant={errorCode === "BACKEND_UNREACHABLE" ? "warning" : "destructive"}
        />
      )}

      {/* State-based bar: not connected → Connect (disabled with its reason
          while there is nothing to connect); waiting for the first ping →
          disabled Connect with spinner; live → Stop sharing only. */}
      <div className="fixed inset-x-0 bottom-0 z-10 border-t border-border bg-card">
        <div className="mx-auto flex w-full max-w-xl flex-col gap-3 p-4 pb-[calc(1rem+4.5rem)]">
          {phase === "live" ? (
            <Button size="action" variant="outline" onClick={handleStop} disabled={busy}>
              {busy && <Loader2 className="size-5 animate-spin" aria-hidden />}
              <Typography variant="label">
                {t(locale, "assignments.stopSharing")}
              </Typography>
            </Button>
          ) : hasStartedTicket && !stopped && configUrl ? (
            <>
              <Button size="action" disabled>
                <Loader2 className="size-5 animate-spin" aria-hidden />
                <Typography variant="label">{t(locale, "connect.connectCta")}</Typography>
              </Button>
              <button
                type="button"
                onClick={handleConnect}
                disabled={busy}
                className="min-h-(--touch-min) text-sm font-medium text-muted-foreground underline underline-offset-4 disabled:opacity-50"
              >
                {t(locale, "connect.newConfig")}
              </button>
            </>
          ) : !hasStartedTicket ? (
            <>
              <Button size="action" disabled>
                <Typography variant="label">{t(locale, "connect.connectCta")}</Typography>
              </Button>
              <Typography variant="caption" className="text-center text-muted-foreground">
                {hasOpenTicket ? t(locale, "connect.noWindow") : t(locale, "connect.noTasks")}
              </Typography>
            </>
          ) : (
            <>
              <Button size="action" onClick={handleConnect} disabled={busy}>
                {busy && <Loader2 className="size-5 animate-spin" aria-hidden />}
                <Typography variant="label">{t(locale, "connect.connectCta")}</Typography>
              </Button>
              {stopped && (
                <Typography variant="caption" className="text-center text-muted-foreground">
                  {t(locale, "assignments.sharingStopped")}
                </Typography>
              )}
            </>
          )}
          <div className="flex items-center justify-center gap-4">
            <a
              href={PLAY_STORE}
              target="_blank"
              rel="noopener noreferrer"
              className="text-sm font-medium text-muted-foreground underline underline-offset-4"
            >
              {t(locale, "connect.storeAndroid")}
            </a>
            <a
              href={APP_STORE}
              target="_blank"
              rel="noopener noreferrer"
              className="text-sm font-medium text-muted-foreground underline underline-offset-4"
            >
              {t(locale, "connect.storeIOS")}
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}
