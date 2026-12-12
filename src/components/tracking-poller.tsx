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

// Waiting sub-state from the phone heartbeat: the server bumps it on every
// ping that passed credentials — stored or discarded. So the driver sees
// WHY nothing "happened" yet instead of an eternal silent wait:
//  - silent: no heartbeat at all → the import dialog is pending / app dead
//  - weak:   heartbeats flowing but every fix discarded (accuracy > 30 m,
//            typical indoors) → step outside
//  - fresh:  first seconds after firing the deep link — give it a moment
//            before claiming "silent".
type WaitReason = "fresh" | "silent" | "weak" | "trying";

const FAST_MS = 15_000; // 15s × 2min, then 60s backoff (decision 3, bounded)
const FAST_WINDOW_MS = 2 * 60_000;
const SILENT_AFTER_MS = 12_000;
const LINK_GRACE_MS = 1500; // deep-link handoff check
const CONFIG_KEY = "waha-driver-track-config";
const CONFIG_TTL_MS = 10 * 60_000;

// The issued config survives Android recycling the PWA while the driver is
// in OwnTracks: sessionStorage restore puts the page back into "waiting"
// instead of offering an active Connect whose tap would issue a fresh link
// and invalidate the config the driver just imported (version bump).
function loadSavedConfig(): { configUrl: string; configText?: string; at: number } | null {
  try {
    const raw = window.sessionStorage.getItem(CONFIG_KEY);
    if (!raw) return null;
    const saved = JSON.parse(raw) as {
      configUrl?: string;
      configText?: string;
      at?: number;
    };
    if (
      typeof saved.configUrl !== "string" ||
      typeof saved.at !== "number" ||
      Date.now() - saved.at > CONFIG_TTL_MS
    ) {
      return null;
    }
    return {
      configUrl: saved.configUrl,
      configText:
        typeof saved.configText === "string" ? saved.configText : undefined,
      at: saved.at,
    };
  } catch {
    return null;
  }
}

function saveConfig(configUrl: string, configText?: string): void {
  try {
    window.sessionStorage.setItem(
      CONFIG_KEY,
      JSON.stringify({ configUrl, configText, at: Date.now() }),
    );
  } catch {
    // Storage unavailable — a recycle just falls back to a fresh Connect.
  }
}

function clearConfig(): void {
  try {
    window.sessionStorage.removeItem(CONFIG_KEY);
  } catch {
    // Storage unavailable — nothing to clear.
  }
}

// Fire a deep link the way browsers trust: a real anchor click carries the
// tap's user activation. On Android, wrap the custom scheme in an
// intent:// URL — Chromium (Brave included) routes those to the OS handler
// with a proper external-app dialog, while a raw `owntracks://` navigation
// from a page is silently swallowed. iOS keeps the plain scheme.
const OWNTRACKS_ANDROID_PACKAGE = "org.owntracks.android";

function toIntentUrl(url: string): string {
  const m = /^owntracks:\/\/([\s\S]*)$/.exec(url);
  if (!m) return url;
  return `intent://${m[1]}#Intent;scheme=owntracks;package=${OWNTRACKS_ANDROID_PACKAGE};end`;
}

function fireDeepLink(url: string, onMissed: () => void): void {
  const isAndroid = /Android/i.test(navigator.userAgent);
  const href = isAndroid ? toIntentUrl(url) : url;
  const a = document.createElement("a");
  a.href = href;
  a.rel = "noopener";
  document.body.appendChild(a);
  a.click();
  a.remove();
  // Handoff check: if the page is still visible after the grace
  // window, the deep link did not open the app — surface the install
  // hint instead of leaving the driver with a silent nothing.
  setTimeout(() => {
    if (document.visibilityState === "visible") onMissed();
  }, LINK_GRACE_MS);
}

const PLAY_STORE = "https://play.google.com/store/apps/details?id=org.owntracks.android";
const APP_STORE = "https://apps.apple.com/us/app/owntracks/id692424691";

// D6 → D7 lifecycle. One primary action at a time: Connect (no config
// yet) or Open OwnTracks (re-fire the known config). Stop is always
// visible while a trip is open, and "new config" covers rotation cases.
// Auto-retries with backoff while a Started ticket is open; a manual or
// trip-auto stop quiets the phone server-side (stopped flag), so the
// poller parks until the driver reconnects.
// Liveness baseline is server-side (lastLinkIssuedAt) — no phone clock
// involved, so a skewed phone can no longer suppress "connected".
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
  const [waitReason, setWaitReason] = useState<WaitReason>("fresh");
  const [waitStart, setWaitStart] = useState(() => Date.now());
  const [linkMissed, setLinkMissed] = useState(false);
  const [errorCode, setErrorCode] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);
  // Restored first (Android recycled the page mid-import) so the driver
  // lands back on the waiting spinner, never on an active Connect that
  // would invalidate the config they just imported.
  const [configUrl, setConfigUrl] = useState<string | null>(() =>
    hasStartedTicket ? loadSavedConfig()?.configUrl ?? null : null,
  );
  const [configText, setConfigText] = useState<string | null>(() =>
    hasStartedTicket ? loadSavedConfig()?.configText ?? null : null,
  );
  const [stopped, setStopped] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Refresh the feed when the driver comes back from OwnTracks: the open /
  // started ticket list may have changed while the PWA was backgrounded,
  // and a stale "no open tasks" is worse than a slow one.
  useEffect(() => {
    if (!hasStartedTicket && !hasOpenTicket) return;
    const onVisible = () => {
      if (document.visibilityState === "visible") router.refresh();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [hasStartedTicket, hasOpenTicket, router]);

  useEffect(() => {
    if (!hasStartedTicket || stopped) return;
    let cancelled = false;
    const run = async () => {
      if (cancelled) return;
      const res = await pollStatusAction();
      if (cancelled) return;
      if (res === null) {
        router.push("/login?reason=expired");
        return;
      }
      if (res.lastAcceptedAt) setLastPing(res.lastAcceptedAt);
      const elapsed = Date.now() - waitStart;
      if (res.connected) {
        setPhase("live");
        setTrackState(true).catch(() => {});
      } else if (elapsed > FAST_WINDOW_MS) {
        setPhase("failed");
      }
      // Waiting sub-state from this poll's heartbeat (never in render —
      // Date.now() is impure; this is the effect body, always fresh).
      setWaitReason(
        res.lastAttemptAt && res.lastAttemptAccuracy != null && res.lastAttemptAccuracy > 30
          ? "weak"
          : res.lastAttemptAt
            ? "trying"
            : elapsed > SILENT_AFTER_MS
              ? "silent"
              : "fresh",
      );
      timerRef.current = setTimeout(run, elapsed < FAST_WINDOW_MS ? FAST_MS : 60_000);
    };
    const t = setTimeout(run, 2_000);
    return () => {
      cancelled = true;
      clearTimeout(t);
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [hasStartedTicket, stopped, router, waitStart]);

  async function handleConnect() {
    setBusy(true);
    setErrorCode(undefined);
    try {
      const res = await connectAction();
      if (res.ok && res.configUrl) {
        setConfigUrl(res.configUrl);
        setConfigText(res.configText ?? null);
        saveConfig(res.configUrl, res.configText);
        setLinkMissed(false);
        setStopped(false);
        setWaitStart(Date.now());
        setWaitReason("fresh");
        setPhase("waiting");
        fireDeepLink(res.configUrl, () => setLinkMissed(true));
      } else {
        setErrorCode(res.code);
      }
    } catch {
      setErrorCode("BACKEND_UNREACHABLE");
    } finally {
      setBusy(false);
    }
  }

  async function handleReopen() {
    // Retry WITHOUT punishing: re-fires the already-issued config — no
    // backend call, no version bump, so a just-imported setup stays valid.
    if (!configUrl) return;
    setLinkMissed(false);
    setWaitStart(Date.now());
    setWaitReason("fresh");
    if (phase !== "waiting") setPhase("waiting");
    fireDeepLink(configUrl, () => setLinkMissed(true));
  }

  function handleDownloadFile() {
    // Browser-proof fallback: a downloaded .otrc file opens OwnTracks
    // through Android's file association, bypassing custom-scheme
    // navigation entirely (some browsers swallow those silently).
    if (!configText) return;
    const blob = new Blob([configText], { type: "application/otrc" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "waha-tracking.otrc";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  }

  async function handleStop() {
    setBusy(true);
    setErrorCode(undefined);
    try {
      const res = await stopSharingAction();
      if (res.ok) {
        setConfigUrl(null);
        setConfigText(null);
        clearConfig();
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

  // Waiting message from the heartbeat state set by the poll loop.
  const badge =
    phase === "live" ? (
      <TrackStateChip state="LIVE" locale={locale} />
    ) : phase === "failed" ? (
      <TrackStateChip state="LOST" locale={locale} />
    ) : phase === "waiting" ? (
      <TrackStateChip state="STALE" locale={locale} />
    ) : (
      <Badge variant="secondary">OFF</Badge>
    );

  const waitingText =
    waitReason === "weak"
      ? t(locale, "connect.stateWeak")
      : waitReason === "silent"
        ? t(locale, "connect.stateSilent")
        : t(locale, "connect.stateWaiting");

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
                ? waitReason === "weak"
                  ? waitingText
                  : t(locale, "connect.stateFailed")
                : phase === "waiting"
                  ? waitingText
                  : stopped
                    ? t(locale, "assignments.sharingStopped")
                    : hasOpenTicket
                      ? t(locale, "connect.noWindow")
                      : t(locale, "connect.soon")}
          </Typography>
          {phase === "waiting" && (
            <Typography variant="caption">{t(locale, "connect.approveHint")}</Typography>
          )}
          {phase !== "idle" && (
            <Typography variant="caption">{t(locale, "connect.checking")}</Typography>
          )}
        </CardContent>
      </Card>

      {linkMissed && (
        <ErrorAlert
          error={t(locale, "connect.installMissed")}
          variant="warning"
        />
      )}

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
                onClick={handleReopen}
                disabled={busy}
                className="min-h-(--touch-min) text-sm font-medium text-muted-foreground underline underline-offset-4 disabled:opacity-50"
              >
                {t(locale, "connect.reopenOwnTracks")}
              </button>
              <button
                type="button"
                onClick={handleConnect}
                disabled={busy}
                className="min-h-(--touch-min) text-sm font-medium text-muted-foreground underline underline-offset-4 disabled:opacity-50"
              >
                {t(locale, "connect.newConfig")}
              </button>
              {configText && (
                <button
                  type="button"
                  onClick={handleDownloadFile}
                  disabled={busy}
                  className="min-h-(--touch-min) text-sm font-medium text-muted-foreground underline underline-offset-4 disabled:opacity-50"
                >
                  {t(locale, "connect.downloadConfig")}
                </button>
              )}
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
