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
import { getClientHints } from "@/lib/delivery/client-hints";
import type { LinkPayload, SetupPayload } from "@/lib/delivery/service";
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
const LINK_KEY_PREFIX = "waha-driver-track-link";
const CONFIG_TTL_MS = 10 * 60_000;

function isLinkPayload(v: unknown): v is LinkPayload {
  if (!v || typeof v !== "object") return false;
  const p = v as LinkPayload;
  return (
    typeof p.provider === "string" &&
    !!p.primaryAction &&
    typeof p.primaryAction.type === "string"
  );
}

// The issued payload survives Android recycling the PWA while the driver is
// in the tracking app: sessionStorage restore puts the page back into
// "waiting" instead of offering an active Connect whose tap would issue a
// fresh link and invalidate the config the driver just imported (version
// bump). Key includes the provider so configs never clobber each other.
function loadSavedPayload(provider: string): LinkPayload | null {
  try {
    const raw = window.sessionStorage.getItem(`${LINK_KEY_PREFIX}:${provider}`);
    if (!raw) return null;
    const saved = JSON.parse(raw) as { payload?: unknown; at?: number };
    if (
      !isLinkPayload(saved.payload) ||
      typeof saved.at !== "number" ||
      Date.now() - saved.at > CONFIG_TTL_MS
    ) {
      return null;
    }
    return saved.payload;
  } catch {
    return null;
  }
}

function savePayload(payload: LinkPayload): void {
  try {
    window.sessionStorage.setItem(
      `${LINK_KEY_PREFIX}:${payload.provider}`,
      JSON.stringify({ payload, at: Date.now() }),
    );
  } catch {
    // Storage unavailable — a recycle just falls back to a fresh Connect.
  }
}

function clearPayload(provider: string): void {
  try {
    window.sessionStorage.removeItem(`${LINK_KEY_PREFIX}:${provider}`);
  } catch {
    // Storage unavailable — nothing to clear.
  }
}

// Fire a deep link the way browsers trust: a real anchor click carries the
// tap's user activation. On Android, wrap the custom scheme in an
// intent:// URL — Chromium (Brave included) routes those to the OS handler
// with a proper external-app dialog, while a raw custom-scheme navigation
// from a page is silently swallowed. iOS keeps the plain scheme. The scheme
// and Android package come from the payload itself (package = the `id=`
// param of the store link) — no provider branching here.
function toIntentUrl(url: string, pkg?: string): string {
  const m = /^([a-z][a-z0-9+.-]*):\/\/([\s\S]*)$/i.exec(url);
  if (!m) return url;
  const pkgPart = pkg ? `;package=${pkg}` : "";
  return `intent://${m[2]}#Intent;scheme=${m[1]}${pkgPart};end`;
}

function packageFromStoreLink(url?: string): string | undefined {
  if (!url) return undefined;
  const m = /[?&]id=([^&]+)/.exec(url);
  return m ? decodeURIComponent(m[1]) : undefined;
}

function fireDeepLink(url: string, pkg: string | undefined, onMissed: () => void): void {
  const isAndroid = /Android/i.test(navigator.userAgent);
  const href = isAndroid ? toIntentUrl(url, pkg) : url;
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

// Browser-proof download fallback derived from the deep link itself: if the
// payload URL carries an inline base64 config, decode it back to the raw
// config text (the `.otrc` file). Capability detection on the URL format —
// providers without an inline config simply yield no download button.
function downloadTextFromPayload(payload: LinkPayload | null): string | undefined {
  const url = payload?.primaryAction.url;
  if (!url) return undefined;
  const m = /[?&]inline=([^&]+)/.exec(url);
  if (!m) return undefined;
  try {
    return atob(m[1]);
  } catch {
    return undefined;
  }
}

// D6 → D7 lifecycle. One primary action at a time: Connect (no config
// yet) or Open the tracking app (re-fire the known deep link). Stop is
// always visible while a trip is open, and "new config" covers rotation
// cases. The provider payload is rendered generically — this component
// never branches on `provider` name (Phase 2, Flow B).
// Auto-retries with backoff while a Started ticket is open; a manual or
// trip-auto stop quiets the phone server-side (stopped flag), so the
// poller parks until the driver reconnects.
// Liveness baseline is server-side (lastLinkIssuedAt) — no phone clock
// involved, so a skewed phone can no longer suppress "connected".
export function TrackingPoller({
  locale,
  hasStartedTicket,
  hasOpenTicket = false,
  setup,
}: {
  locale: Locale;
  hasStartedTicket: boolean;
  hasOpenTicket?: boolean;
  /** Guide/store payload from the server (no token issued); null on outage. */
  setup: SetupPayload | null;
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
  // would invalidate the config they just imported. Keyed by the setup
  // provider the page resolved (env default server-side).
  const [payload, setPayload] = useState<LinkPayload | null>(() =>
    hasStartedTicket && setup ? loadSavedPayload(setup.provider) : null,
  );
  const configText = downloadTextFromPayload(payload) ?? null;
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
      const res = await connectAction(getClientHints());
      if (res.ok && res.payload) {
        setPayload(res.payload);
        savePayload(res.payload);
        setLinkMissed(false);
        setStopped(false);
        setWaitStart(Date.now());
        setWaitReason("fresh");
        setPhase("waiting");
        firePrimaryAction(res.payload);
      } else {
        setErrorCode(res.code);
      }
    } catch {
      setErrorCode("BACKEND_UNREACHABLE");
    } finally {
      setBusy(false);
    }
  }

  // Open whatever the payload says to open. `native`/`none` actions have no
  // deep link to fire — the waiting poller/D7 is the whole UX there.
  function firePrimaryAction(p: LinkPayload) {
    if (p.primaryAction.type !== "deeplink" || !p.primaryAction.url) return;
    fireDeepLink(
      p.primaryAction.url,
      packageFromStoreLink(p.storeLinks.android),
      () => setLinkMissed(true),
    );
  }

  async function handleReopen() {
    // Retry WITHOUT punishing: re-fires the already-issued config — no
    // backend call, no version bump, so a just-imported setup stays valid.
    if (!payload) return;
    setLinkMissed(false);
    setWaitStart(Date.now());
    setWaitReason("fresh");
    if (phase !== "waiting") setPhase("waiting");
    firePrimaryAction(payload);
  }

  function handleDownloadFile() {
    // Browser-proof fallback: a downloaded config file opens the tracking
    // app through Android's file association, bypassing custom-scheme
    // navigation entirely (some browsers swallow those silently). Text is
    // derived generically from an inline-config deep link (see helper).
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
        if (payload) clearPayload(payload.provider);
        else if (setup) clearPayload(setup.provider);
        setPayload(null);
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
          ) : hasStartedTicket && !stopped && payload ? (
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
                {t(locale, "connect.reopenApp")}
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
          {(payload?.storeLinks.android ?? setup?.storeLinks.android) && (
            <div className="flex items-center justify-center gap-4">
              {(payload?.storeLinks.android ?? setup?.storeLinks.android) && (
                <a
                  href={payload?.storeLinks.android ?? setup?.storeLinks.android}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-sm font-medium text-muted-foreground underline underline-offset-4"
                >
                  {t(locale, "connect.storeAndroid")}
                </a>
              )}
              {(payload?.storeLinks.ios ?? setup?.storeLinks.ios) && (
                <a
                  href={payload?.storeLinks.ios ?? setup?.storeLinks.ios}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-sm font-medium text-muted-foreground underline underline-offset-4"
                >
                  {t(locale, "connect.storeIOS")}
                </a>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
