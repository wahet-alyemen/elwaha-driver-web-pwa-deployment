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
  getSetupAction,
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
//  - contact: an authenticated ping at/under the contact ceiling arrived
//            but no fix ≤30 m stored yet — app is connected, GPS weak.
type WaitReason = "fresh" | "silent" | "weak" | "trying" | "contact";

const FAST_MS = 15_000; // 15s × 2min, then 60s backoff (decision 3, bounded)
const FAST_WINDOW_MS = 2 * 60_000;
const SILENT_AFTER_MS = 12_000;
const LINK_GRACE_MS = 1500; // deep-link handoff check
const LINK_KEY_PREFIX = "waha-driver-track-link";
// Restore TTL aligned with the backend reuse window (5 min): a restored
// payload is display-only (manual fields / store links) and is NEVER
// fired — firing always goes through a fresh D6 request (request-on-fire).
const CONFIG_TTL_MS = 5 * 60_000;
const STUCK_AFTER_MS = 45_000; // no ping attempt this long after issue → recovery affordances
// Module-scope clock read for event handlers (keeps the purity lint from
// inferring render-time impurity on handler bodies).
const receiptNow = () => Date.now();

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
// The restored payload is display-only (steps/manual fields/store links);
// firing a deep link always goes through a fresh D6 request — see
// handleReopen (request-on-fire), so a restored payload can never replay
// a stale token version into the phone.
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

// Stopped marker: display-only hint so a reload/remount paints idle
// immediately instead of waiting→live from a stale stored point. Holds
// NO credential — just a flag + timestamp. The backend `state` field is
// authoritative and corrects this within one poll (~2s) if it disagrees.
const STOPPED_KEY = "waha-driver-track-stopped";

function loadStoppedMarker(): boolean {
  try {
    return window.sessionStorage.getItem(STOPPED_KEY) !== null;
  } catch {
    return false;
  }
}

function saveStoppedMarker(): void {
  try {
    window.sessionStorage.setItem(STOPPED_KEY, JSON.stringify({ at: Date.now() }));
  } catch {
    // Storage unavailable — backend state still corrects on first poll.
  }
}

function clearStoppedMarker(): void {
  try {
    window.sessionStorage.removeItem(STOPPED_KEY);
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
  const [phase, setPhase] = useState<PollState>(() =>
    loadStoppedMarker() ? "idle" : hasStartedTicket ? "waiting" : "idle",
  );
  const [lastPing, setLastPing] = useState<string | null>(null);
  const [waitReason, setWaitReason] = useState<WaitReason>("fresh");
  const [waitStart, setWaitStart] = useState(() => Date.now());
  // Stuck: no authenticated ping attempt since this issue after 45s —
  // recovery affordances (Reopen/New config/manual fields) appear without
  // waiting for the full failed phase.
  const [stuck, setStuck] = useState(false);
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
  const [stopped, setStopped] = useState(() => loadStoppedMarker());
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // ── Provider picker (non-native only) ─────────────────────────
  // Installed PWA / browser: driver picks the tracking app; choice persists
  // per install and drives setup fetch + D6 hint. Native wrapper
  // (Capacitor): picker never renders and no provider hint is sent — the
  // wrapper path resolves server-side. Detected after mount (client-only).
  const [isNative, setIsNative] = useState(false);
  const [localSetup, setLocalSetup] = useState<SetupPayload | null>(setup);
  const [selectedProvider, setSelectedProvider] = useState<string>(
    setup?.provider ?? "owntracks",
  );
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  // Two-tap guard on "new config": first tap arms, second tap within 3s
  // actually re-issues (which bumps the token and invalidates the phone's
  // current import) — one accidental tap must never do that.
  const [confirmNewConfig, setConfirmNewConfig] = useState(false);
  const confirmTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Caption under the picker once the driver switches provider mid-session:
  // the other app's setup goes stale until they switch back and reconnect.
  const [providerSwitched, setProviderSwitched] = useState(false);

  useEffect(() => {
    return () => {
      if (confirmTimerRef.current) clearTimeout(confirmTimerRef.current);
    };
  }, []);

  useEffect(() => {
    // Client-only reads deferred past mount (SSR renders defaults; the
    // picker appears once device facts are known — never in a wrapper).
    const raf = requestAnimationFrame(() => {
      setIsNative(getClientHints().native);
      try {
        const stored = window.localStorage.getItem("waha-driver-track-provider");
        if (stored) setSelectedProvider(stored);
      } catch {
        // storage unavailable — server default stands
      }
    });
    return () => cancelAnimationFrame(raf);
  }, []);

  async function selectProvider(provider: string) {
    if (provider === selectedProvider) return;
    setSelectedProvider(provider);
    try {
      window.localStorage.setItem("waha-driver-track-provider", provider);
    } catch {
      // storage unavailable — choice lasts for this session only
    }
    // Safe switch: clear the displayed payload and reset the wait — the
    // other app's saved config stays in sessionStorage but is not shown
    // or fired from here. The driver taps Connect once: the deep link
    // re-applies a current token into this app (server reuse window keeps
    // it bump-free when still valid). Nothing breaks server-side.
    setProviderSwitched(true);
    setPayload(null);
    setLastPing(null);
    setStuck(false);
    setLinkMissed(false);
    setConfirmNewConfig(false);
    if (confirmTimerRef.current) clearTimeout(confirmTimerRef.current);
    setWaitStart(receiptNow());
    setWaitReason("fresh");
    setPhase(loadStoppedMarker() ? "idle" : hasStartedTicket ? "waiting" : "idle");
    setErrorCode(undefined);
    const fresh = await getSetupAction(provider);
    if (fresh) {
      setLocalSetup(fresh);
    } else {
      setErrorCode("PROVIDER_NOT_ALLOWED");
    }
  }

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
      // Three-state authority: stopped parks the poller regardless of any
      // pre-stop stored point (backend `connected` is already false then).
      if (res.state === "stopped" || res.stopped) {
        setStopped(true);
        setPhase("idle");
        setStuck(false);
        saveStoppedMarker();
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
        !res.connected && res.firstContactAt
          ? "contact"
          : res.lastAttemptAt && res.lastAttemptAccuracy != null && res.lastAttemptAccuracy > 30
            ? "weak"
            : res.lastAttemptAt
              ? "trying"
              : elapsed > SILENT_AFTER_MS
                ? "silent"
                : "fresh",
      );
      const attemptMs = res.lastAttemptAt ? new Date(res.lastAttemptAt).getTime() : null;
      setStuck(
        !res.connected &&
          elapsed > STUCK_AFTER_MS &&
          (attemptMs === null || attemptMs < waitStart),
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
      const hints = getClientHints();
      const res = await connectAction(
        hints.native ? hints : { ...hints, provider: selectedProvider },
      );
      if (res.ok && res.payload) {
        setPayload(res.payload);
        savePayload(res.payload);
        setLinkMissed(false);
        setStopped(false);
        clearStoppedMarker();
        setStuck(false);
        setWaitStart(receiptNow());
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

  // Fire the payload's secondary action (e.g. Traccar Start): import alone
  // does not begin sending, so this is the tap that actually starts the
  // first ping. A miss surfaces the same install hint as the primary link.
  function handleSecondary() {
    const action = payload?.secondaryAction;
    if (!action || action.type !== "deeplink" || !action.url) return;
    fireDeepLink(action.url, packageFromStoreLink(payload.storeLinks.android), () =>
      setLinkMissed(true),
    );
  }

  // Two-tap confirm for "new config": arm on first tap (caption swaps to
  // the replace warning for 3s), re-issue only on the confirming tap.
  function handleNewConfig() {
    if (!confirmNewConfig) {
      setConfirmNewConfig(true);
      if (confirmTimerRef.current) clearTimeout(confirmTimerRef.current);
      confirmTimerRef.current = setTimeout(() => setConfirmNewConfig(false), 3000);
      return;
    }
    setConfirmNewConfig(false);
    if (confirmTimerRef.current) clearTimeout(confirmTimerRef.current);
    void handleConnect();
  }

  // Request-on-fire: NEVER replay a saved payload. Reopen performs a
  // fresh D6 request and fires whatever the backend returns right now.
  // Inside the backend reuse window (<5 min, no stored point yet) that
  // request returns the SAME version — a just-imported setup stays valid
  // (the Flow-A double-tap protection). Outside it the backend bumps and
  // this same tap fires the new link, so the import dialog heals it.
  // A saved payload can therefore never import a stale token version.
  async function handleReopen() {
    await handleConnect();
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
        else if (localSetup) clearPayload(localSetup.provider);
        setPayload(null);
        // Park the poller: the server flag already quieted the phone, and
        // resuming happens through Connect (re-issue clears the flag).
        // Marker survives the router.refresh() remount below; backend
        // `state: "stopped"` on next poll keeps it parked regardless.
        setStopped(true);
        saveStoppedMarker();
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
    waitReason === "contact"
      ? t(locale, "connect.stateContact")
      : waitReason === "weak"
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
          {/* Manual entry is fallback-only: shown when the deep link
              missed or the wait already failed — never during the wait. */}
          {payload?.manualSetup && (linkMissed || phase === "failed" || stuck) && (
            <div className="flex flex-col gap-3 pt-1">
              <ol className="flex flex-col gap-1.5">
                {payload.steps.map((key, i) => (
                  <li key={key} className="flex items-start gap-2">
                    <span
                      aria-hidden
                      className="flex size-5 shrink-0 items-center justify-center rounded-full bg-primary text-[11px] font-bold text-primary-foreground"
                    >
                      {i + 1}
                    </span>
                    <Typography variant="caption">{t(locale, key)}</Typography>
                  </li>
                ))}
              </ol>
              {payload.manualSetup.fields.map((field) => (
                <div key={field.labelKey} className="flex flex-col gap-1">
                  <Typography variant="caption">{t(locale, field.labelKey)}</Typography>
                  <div className="flex items-center gap-2">
                    <code
                      dir="ltr"
                      className="min-w-0 flex-1 break-all rounded-md bg-muted px-2 py-1.5 text-left text-xs select-all"
                    >
                      {field.value}
                    </code>
                    <button
                      type="button"
                      className="shrink-0 text-sm font-medium text-muted-foreground underline underline-offset-4"
                      onClick={() => {
                        void navigator.clipboard?.writeText(field.value).catch(() => {});
                        setCopiedKey(field.labelKey);
                      }}
                    >
                      {t(locale, copiedKey === field.labelKey ? "connect.copied" : "connect.copy")}
                    </button>
                  </div>
                </div>
              ))}
            </div>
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

      {/* Provider picker — installed PWA/browser only (never in a native
          wrapper). Choice persists per install and drives setup + D6 hint. */}
      {!isNative && (
        <div
          role="radiogroup"
          aria-label={t(locale, "connect.providerChoice")}
          className="flex gap-2"
        >
          {(
            [
              { id: "owntracks", labelKey: "connect.providerOwntracks" },
              { id: "traccar", labelKey: "connect.providerTraccar" },
            ] as const
          ).map((option) => (
            <button
              key={option.id}
              type="button"
              role="radio"
              aria-checked={selectedProvider === option.id}
              onClick={() => void selectProvider(option.id)}
              disabled={busy}
              className={
                selectedProvider === option.id
                  ? "min-h-(--touch-min) flex-1 rounded-md bg-primary px-3 text-sm font-medium text-primary-foreground disabled:opacity-50"
                  : "min-h-(--touch-min) flex-1 rounded-md border border-border bg-card px-3 text-sm font-medium text-muted-foreground disabled:opacity-50"
              }
            >
              {t(locale, option.labelKey)}
            </button>
          ))}
        </div>
      )}

      {providerSwitched && !isNative && (
        <Typography variant="caption" className="text-center text-muted-foreground">
          {t(locale, "connect.providerSwitchWarn")}
        </Typography>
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
              {/* Waiting bar stays near-empty: disabled Connect + the
                  payload's Start action only. Reopen / new config /
                  download appear solely on link-missed or failed. */}
              <Button size="action" disabled>
                <Loader2 className="size-5 animate-spin" aria-hidden />
                <Typography variant="label">{t(locale, "connect.connectCta")}</Typography>
              </Button>
              {payload.secondaryAction?.type === "deeplink" && payload.secondaryAction.url && (
                <Button
                  size="action"
                  variant="secondary"
                  onClick={handleSecondary}
                  disabled={busy}
                >
                  <Typography variant="label">
                    {t(
                      locale,
                      payload.secondaryAction.labelKey ?? "connect.startTrackingAction",
                    )}
                  </Typography>
                </Button>
              )}
              {(linkMissed || phase === "failed" || stuck) && (
                <>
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
                    onClick={handleNewConfig}
                    disabled={busy}
                    className="min-h-(--touch-min) text-sm font-medium text-muted-foreground underline underline-offset-4 disabled:opacity-50"
                  >
                    {t(
                      locale,
                      confirmNewConfig ? "connect.replaceConfirm" : "connect.newConfig",
                    )}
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
          {(payload?.storeLinks.android ?? localSetup?.storeLinks.android) && (
            <div className="flex items-center justify-center gap-4">
              {(payload?.storeLinks.android ?? localSetup?.storeLinks.android) && (
                <a
                  href={payload?.storeLinks.android ?? localSetup?.storeLinks.android}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-sm font-medium text-muted-foreground underline underline-offset-4"
                >
                  {t(locale, "connect.storeAndroid")}
                </a>
              )}
              {(payload?.storeLinks.ios ?? localSetup?.storeLinks.ios) && (
                <a
                  href={payload?.storeLinks.ios ?? localSetup?.storeLinks.ios}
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
