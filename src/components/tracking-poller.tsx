"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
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

// D6 → D7 lifecycle. Bottom bar morphs Connect → Open OwnTracks →
// Stop sharing. Auto-retries with backoff while a Started ticket is
// open; everything dies with the trip (phone-light rule).
export function TrackingPoller({
  locale,
  hasStartedTicket,
}: {
  locale: Locale;
  hasStartedTicket: boolean;
}) {
  const router = useRouter();
  const [phase, setPhase] = useState<PollState>(hasStartedTicket ? "waiting" : "idle");
  const [lastPing, setLastPing] = useState<string | null>(null);
  const [errorCode, setErrorCode] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);
  const [configUrl, setConfigUrl] = useState<string | null>(null);
  const sinceRef = useRef<string>(new Date().toISOString());
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!hasStartedTicket) return;
    let stopped = false;
    sinceRef.current = new Date().toISOString();
    const run = async () => {
      if (stopped) return;
      const res = await pollStatusAction(sinceRef.current);
      if (stopped) return;
      if (res === null) {
        router.push("/login");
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
      stopped = true;
      clearTimeout(t);
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [hasStartedTicket, router]);

  async function handleConnect() {
    setBusy(true);
    setErrorCode(undefined);
    const res = await connectAction();
    setBusy(false);
    if (res.ok && res.configUrl) {
      setConfigUrl(res.configUrl);
      window.location.href = res.configUrl;
    } else {
      setErrorCode(res.code);
    }
  }

  function handleOpenOwnTracks() {
    if (configUrl) window.location.href = configUrl;
    else void handleConnect();
  }

  async function handleStop() {
    setBusy(true);
    const res = await stopSharingAction();
    setBusy(false);
    if (res.ok) {
      setConfigUrl(null);
      // Fresh baseline: the pre-stop point must not count as live.
      sinceRef.current = new Date().toISOString();
      setPhase("idle");
      router.refresh();
    } else {
      setErrorCode(res.code);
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
                  : t(locale, "connect.soon")}
          </Typography>
          {phase !== "idle" && (
            <Typography variant="caption">{t(locale, "connect.checking")}</Typography>
          )}
        </CardContent>
      </Card>

      {errorCode && <ErrorAlert error={tErrorCode(locale, errorCode)} />}

      {hasStartedTicket && (
        <div className="fixed inset-x-0 bottom-0 z-10 border-t border-border bg-card">
          <div className="mx-auto flex w-full max-w-xl flex-col gap-3 p-4 pb-[calc(1rem+4.5rem)]">
            {phase === "live" ? (
              <Button size="action" variant="outline" onClick={handleStop} disabled={busy}>
                <Typography variant="label">
                  {t(locale, "assignments.stopSharing")}
                </Typography>
              </Button>
            ) : (
              <>
                <Button size="action" onClick={handleConnect} disabled={busy}>
                  <Typography variant="label">{t(locale, "connect.connectCta")}</Typography>
                </Button>
                {configUrl !== null || phase !== "idle" ? (
                  <Button size="action" variant="secondary" onClick={handleOpenOwnTracks} disabled={busy}>
                    <Typography variant="label">
                      {t(locale, "connect.openOwnTracks")}
                    </Typography>
                  </Button>
                ) : null}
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
      )}
    </div>
  );
}
