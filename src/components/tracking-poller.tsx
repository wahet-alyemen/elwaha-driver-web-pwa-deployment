"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Typography } from "@/components/ui/typography";
import { ErrorAlert } from "@/components/error-alert";
import {
  connectAction,
  getSetupAction,
  pollStatusAction,
  resetLinkAction,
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

const FAST_MS = 5_000; // 5s × 2min while connecting (seamless LIVE flip), then 60s backoff
const FAST_WINDOW_MS = 2 * 60_000;
const FALLBACK_AFTER_MS = 60_000; // no contact by then → Open-again (primary) / Try-other pair appears
// Real app icons live in public/icons (official OwnTracks playstore icon
// + Traccar mark, white variant for dark buttons).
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
// firing the CONFIG deep link always goes through a fresh D6 request
// (Connect / Try-other), so a restored payload can never replay a stale
// token version into the phone. Reopen only opens the app main screen.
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
function toIntentUrl(url: string, pkg?: string, launchMain = false): string {
  const m = /^([a-z][a-z0-9+.-]*):\/\/([\s\S]*)$/i.exec(url);
  if (!m) return url;
  const pkgPart = pkg ? `;package=${pkg}` : "";
  // Reopen only: MAIN/LAUNCHER resolves the app's launcher activity
  // directly, instead of falling through the browser to the store when
  // the bare scheme has no exported handler for the empty path.
  const mainPart = launchMain
    ? ";action=android.intent.action.MAIN;category=android.intent.category.LAUNCHER"
    : "";
  return `intent://${m[2]}#Intent;scheme=${m[1]}${pkgPart}${mainPart};end`;
}

function packageFromStoreLink(url?: string): string | undefined {
  if (!url) return undefined;
  const m = /[?&]id=([^&]+)/.exec(url);
  return m ? decodeURIComponent(m[1]) : undefined;
}

function fireDeepLink(
  url: string,
  pkg: string | undefined,
  onMissed: () => void,
  launchMain = false,
): void {
  const isAndroid = /Android/i.test(navigator.userAgent);
  const href = isAndroid ? toIntentUrl(url, pkg, launchMain) : url;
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
  // 1s ticker while waiting → elapsed timer on the connecting button.
  const [nowTick, setNowTick] = useState(() => Date.now());
  // Backend first-contact stamped for the current issue round.
  const [hasContact, setHasContact] = useState(false);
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
  // True once waitStart has been synced from backend lastLinkIssuedAt.
  const waitStartSyncedRef = useRef(false);
  // Mirror of payload for the poll loop's failed-transition guard.
  const payloadRef = useRef<LinkPayload | null>(null);
  useEffect(() => {
    payloadRef.current = payload;
  }, [payload]);

  // ── Primary provider (locked flow) ────────────────────────────
  // Default OwnTracks; last-used provider persists per install and is the
  // primary Connect target. The other app appears only as the timeout
  // fallback (Try-other). Native wrapper: no hint sent (server resolves).
  const [localSetup, setLocalSetup] = useState<SetupPayload | null>(setup);
  const [selectedProvider, setSelectedProvider] = useState<string>(
    setup?.provider ?? "owntracks",
  );
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  // Page sections below the status card (never the bottom bar): Install +
  // Manual stay collapsed in normal flow; Reset is a foot text with a
  // tap-again confirm (admin/dev recovery, not a driver action).
  const [installOpen, setInstallOpen] = useState(false);
  const [manualOpen, setManualOpen] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);

  // A missed deep link (app not installed / not resolved) opens Install so
  // the store link is right there — the only place Play Store belongs. Set
  // from the miss callback itself (event time, not an effect).
  const handleLinkMissed = () => {
    setLinkMissed(true);
    setInstallOpen(true);
  };

  useEffect(() => {
    // Client-only reads deferred past mount (SSR renders defaults; the
    // picker appears once device facts are known — never in a wrapper).
    const raf = requestAnimationFrame(() => {
      try {
        const stored = window.localStorage.getItem("waha-driver-track-provider");
        if (stored) setSelectedProvider(stored);
      } catch {
        // storage unavailable — server default stands
      }
    });
    return () => cancelAnimationFrame(raf);
  }, []);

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

  // Elapsed-timer ticker while connecting (1s re-render, waiting only).
  useEffect(() => {
    if (phase !== "waiting") return;
    const id = setInterval(() => setNowTick(Date.now()), 1000);
    return () => clearInterval(id);
  }, [phase]);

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
      // Sync waitStart to the backend issue stamp once per mount — the
      // elapsed timer + fallback clock then survive page navigation
      // (remount) instead of resetting to 0:00.
      if (res.lastLinkIssuedAt && !waitStartSyncedRef.current) {
        waitStartSyncedRef.current = true;
        setWaitStart(new Date(res.lastLinkIssuedAt).getTime());
      }
      setHasContact(res.firstContactAt != null);
      if (res.lastAcceptedAt) setLastPing(res.lastAcceptedAt);
      const elapsed = Date.now() - waitStart;
      if (res.connected) {
        setPhase("live");
        setTrackState(true).catch(() => {});
      } else if (elapsed > FAST_WINDOW_MS && payloadRef.current) {
        setPhase("failed");
        // Failed phase expands Manual once; the driver can still collapse it.
        setManualOpen(true);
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

  async function handleConnect(providerOverride?: string) {
    setBusy(true);
    setErrorCode(undefined);
    try {
      const hints = getClientHints();
      const res = await connectAction(
        hints.native
          ? hints
          : { ...hints, provider: providerOverride ?? selectedProvider },
      );
      if (res.ok && res.payload) {
        setPayload(res.payload);
        savePayload(res.payload);
        setLinkMissed(false);
        setInstallOpen(false);
        setManualOpen(false);
        setStopped(false);
        clearStoppedMarker();
        setHasContact(false);
        setStuck(false);
        waitStartSyncedRef.current = false;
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
      handleLinkMissed,
    );
  }

  // Fire the payload's secondary action (e.g. Traccar Start): import alone
  // does not begin sending, so this is the tap that actually starts the
  // first ping. A miss surfaces the same install hint as the primary link.
  function handleSecondary() {
    const action = payload?.secondaryAction;
    if (!action || action.type !== "deeplink" || !action.url) return;
    fireDeepLink(action.url, packageFromStoreLink(payload.storeLinks.android), handleLinkMissed);
  }

  // Open-app resuscitation: launch the tracker's main screen only — no
  // config import, no backend call, no token bump. Opening the app
  // re-binds its background location service (documented fix for the
  // silent-after-kill state). Fresh-config healing stays with Connect /
  // Try-other, which fresh-issue via D6 (request-on-fire). Traccar does
  // not use this path (its Start secondary action starts the service).
  function handleReopen() {
    const pkg = packageFromStoreLink(
      payload?.storeLinks.android ?? localSetup?.storeLinks.android,
    );
    const url = selectedProvider === "traccar" ? "org.traccar.client://" : "owntracks://";
    setLinkMissed(false);
    setStuck(false);
    setWaitStart(receiptNow());
    setWaitReason("fresh");
    fireDeepLink(url, pkg, handleLinkMissed, true);
  }

  // Fallback switch: flip to the other app and connect in one tap —
  // fresh issue for that provider (reuse-protected), new import dialog.
  async function handleTryOther() {
    const other = selectedProvider === "owntracks" ? "traccar" : "owntracks";
    setSelectedProvider(other);
    try {
      window.localStorage.setItem("waha-driver-track-provider", other);
    } catch {
      // storage unavailable — choice lasts for this session only
    }
    setPayload(null);
    setLastPing(null);
    setStuck(false);
    setHasContact(false);
    setLinkMissed(false);
    // Timer restarts for the new provider attempt immediately.
    waitStartSyncedRef.current = false;
    setWaitStart(receiptNow());
    setErrorCode(undefined);
    const freshSetup = await getSetupAction(other).catch(() => null);
    if (freshSetup) setLocalSetup(freshSetup);
    await handleConnect(other);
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
        // Nuke local setup: clear BOTH providers' saved payloads and
        // reset the primary back to OwnTracks idle. Backend quiet-stop
        // still drains queued phone points (no version bump here — the
        // explicit Reset action is the token-killing nuke).
        clearPayload("owntracks");
        clearPayload("traccar");
        setPayload(null);
        setSelectedProvider("owntracks");
        try {
          window.localStorage.setItem("waha-driver-track-provider", "owntracks");
        } catch {
          // storage unavailable — choice lasts for this session only
        }
        setLastPing(null);
        setStuck(false);
        setHasContact(false);
        waitStartSyncedRef.current = false;
        setWaitStart(receiptNow());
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

  // Status chip per Doop design spec (34px pill, tone by state).
  const chipSpec =
    phase === "live"
      ? { tone: "bg-success text-success-foreground", label: t(locale, "assignments.trackLive"), icon: "M20 6 9 17l-5-5" }
      : phase === "failed"
        ? { tone: "bg-destructive text-destructive-foreground", label: t(locale, "assignments.trackLost"), icon: "M18 6 6 18M6 6l12 12" }
        : phase === "waiting"
          ? waitReason === "contact"
            ? { tone: "bg-info text-info-foreground", label: t(locale, "assignments.trackStale"), icon: "m3 11 19-9-9 19-2-8-8-2z" }
            : { tone: "bg-warning text-warning-foreground", label: t(locale, "assignments.trackStale"), icon: "M12 6v6l4 2M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20" }
          : { tone: "bg-lost text-lost-foreground", label: "OFF", icon: "M18 6 6 18M6 6l12 12" };
  const badge = (
    <span
      className={`inline-flex h-[34px] items-center gap-[7px] rounded-full px-[14px] text-sm font-extrabold ${chipSpec.tone}`}
    >
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={2.5}
        strokeLinecap="round"
        strokeLinejoin="round"
        className="size-[15px] flex-none"
        aria-hidden="true"
      >
        <path d={chipSpec.icon} />
      </svg>
      {chipSpec.label}
    </span>
  );

  // Full nuke: backend bumps version (every imported config dies) and
  // clears all stamps; locally reset to the OwnTracks idle screen.
  async function handleReset() {
    setBusy(true);
    setErrorCode(undefined);
    try {
      const res = await resetLinkAction();
      if (res.ok) {
        clearPayload("owntracks");
        clearPayload("traccar");
        setPayload(null);
        setSelectedProvider("owntracks");
        try {
          window.localStorage.setItem("waha-driver-track-provider", "owntracks");
        } catch {
          // storage unavailable — choice lasts for this session only
        }
        setLastPing(null);
        setStuck(false);
        setHasContact(false);
        setLinkMissed(false);
        waitStartSyncedRef.current = false;
        setWaitStart(receiptNow());
        setWaitReason("fresh");
        setStopped(false);
        setConfirmReset(false);
        clearStoppedMarker();
        setPhase("idle");
      } else {
        setErrorCode(res.code);
      }
    } catch {
      setErrorCode("BACKEND_UNREACHABLE");
    } finally {
      setBusy(false);
    }
  }

  const otherProvider = selectedProvider === "owntracks" ? "traccar" : "owntracks";
  const currentLogo =
    selectedProvider === "traccar" ? "/icons/traccar-white.svg" : "/icons/owntracks.png";
  const currentLogoDark =
    selectedProvider === "traccar" ? "/icons/traccar.svg" : "/icons/owntracks.png";
  const otherLogoDark =
    otherProvider === "traccar" ? "/icons/traccar.svg" : "/icons/owntracks.png";
  const elapsedMs = Math.max(0, nowTick - waitStart);
  const elapsedLabel = `${Math.floor(elapsedMs / 60_000)}:${String(Math.floor(elapsedMs / 1_000) % 60).padStart(2, "0")}`;
  // Fallback pair appears only when the app never made contact — if the
  // app is talking (weak GPS), switching apps cannot help.
  const showFallback =
    (phase === "waiting" || phase === "failed") &&
    elapsedMs > FALLBACK_AFTER_MS &&
    !hasContact;

  const waitingText =
    showFallback
      ? t(locale, "connect.stateStillTrying")
      :
    waitReason === "contact"
      ? t(locale, "connect.stateContact")
      : waitReason === "weak"
        ? t(locale, "connect.stateWeak")
        : waitReason === "silent"
          ? t(locale, "connect.stateSilent")
          : t(locale, "connect.stateWaiting");

  return (
    <div className="flex flex-col gap-4 pb-24">
      <Card className="rounded-[14px]">
        <CardContent
          className="flex flex-col gap-3 px-[18px] pt-[18px] pb-[18px]"
          aria-live="polite"
        >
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
          {phase === "waiting" && !showFallback && (
            <Typography variant="caption">{t(locale, "connect.approveHint")}</Typography>
          )}
          {phase !== "idle" && (
            <Typography variant="caption">{t(locale, "connect.checking")}</Typography>
          )}
        </CardContent>
      </Card>

      {/* Page sections (scroll area, never the bottom bar): Install and
          Manual setup stay collapsed in normal flow. Manual appears only
          as fallback (miss / failed / stuck / 60s), Install always when a
          store link exists and auto-opens on a missed deep link. */}
      {(payload?.storeLinks.android ??
        payload?.storeLinks.ios ??
        localSetup?.storeLinks.android ??
        localSetup?.storeLinks.ios) && (
        <div className="border-b border-border">
          <button
            type="button"
            onClick={() => setInstallOpen((v) => !v)}
            aria-expanded={installOpen}
            className="flex min-h-12 w-full items-center justify-between gap-3 text-start"
          >
            <Typography variant="caption" className="font-bold text-muted-foreground">
              {t(locale, "connect.installSection")}
            </Typography>
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth={2.5}
              strokeLinecap="round"
              aria-hidden
              className={`size-[18px] shrink-0 text-muted-foreground transition-transform ${installOpen ? "rotate-90" : ""}`}
            >
              <path d="m9 6 6 6-6 6" />
            </svg>
          </button>
          {installOpen && (
            <div className="flex flex-wrap gap-x-4 gap-y-2 pb-4">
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
      )}

      {payload?.manualSetup && (linkMissed || phase === "failed" || stuck || showFallback) && (
        <div className="border-b border-border">
          <button
            type="button"
            onClick={() => setManualOpen((v) => !v)}
            aria-expanded={manualOpen}
            className="flex min-h-12 w-full items-center justify-between gap-3 text-start"
          >
            <Typography variant="caption" className="font-bold text-muted-foreground">
              {t(locale, "connect.manualSection")}
            </Typography>
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth={2.5}
              strokeLinecap="round"
              aria-hidden
              className={`size-[18px] shrink-0 text-muted-foreground transition-transform ${manualOpen ? "rotate-90" : ""}`}
            >
              <path d="m9 6 6 6-6 6" />
            </svg>
          </button>
          {manualOpen && (
            <div className="flex flex-col gap-3 pb-4">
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
              {configText && (
                <button
                  type="button"
                  onClick={handleDownloadFile}
                  disabled={busy}
                  className="text-sm font-medium text-muted-foreground underline underline-offset-4 disabled:opacity-50"
                >
                  {t(locale, "connect.downloadConfig")}
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {/* Reset nuke: page foot only, tiny text, two-tap confirm. Admin/dev
          recovery — deliberately not a driver-facing button. */}
      {payload && (showFallback || phase === "failed" || stuck) && (
        <div className="flex justify-center pt-1">
          <button
            type="button"
            onClick={() => {
              if (!confirmReset) {
                setConfirmReset(true);
                return;
              }
              void handleReset();
            }}
            disabled={busy}
            className="min-h-(--touch-min) text-xs font-medium text-muted-foreground underline underline-offset-4 disabled:opacity-50"
          >
            {t(locale, confirmReset ? "connect.confirmReset" : "connect.resetSetup")}
          </button>
        </div>
      )}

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
        <div className="mx-auto flex w-full max-w-xl flex-col gap-3 px-5 pt-4 pb-[calc(1rem+4.5rem)]">
          {phase === "live" ? (
            <Button size="action" className="h-[60px] text-[19px] font-extrabold" variant="outline" onClick={handleStop} disabled={busy}>
              {busy && <Loader2 className="size-5 animate-spin" aria-hidden />}
              <Typography variant="label">
                {t(locale, "assignments.stopSharing")}
              </Typography>
            </Button>
          ) : hasStartedTicket && !stopped && payload ? (
            <>
              {/* Locked flow: timer button while connecting (0–60s). At the
                  60s no-contact point it is REPLACED by exactly two actions
                  — Open-again / Start primary + Try-other-app. Install,
                  Manual and Reset live in the page sections above. */}
              {!showFallback && (
                <Button size="action" className="h-[60px] text-[19px] font-extrabold" disabled>
                  <Loader2 className="size-5 animate-spin" aria-hidden />
                  <Typography variant="label">
                    {t(locale, "connect.connectCta")}…{" "}
                    <span className="tabular-nums">{elapsedLabel}</span>
                  </Typography>
                </Button>
              )}
              {showFallback ? (
                <>
                  {payload.secondaryAction?.type === "deeplink" &&
                  payload.secondaryAction.url ? (
                    <Button
                      size="action" className="h-[60px] text-[19px] font-extrabold"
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
                  ) : (
                    <Button
                      size="action" className="h-[60px] text-[19px] font-extrabold"
                      onClick={() => void handleReopen()}
                      disabled={busy}
                    >
                      <img
                        src={currentLogoDark}
                        alt=""
                        className="size-6 object-contain"
                      />
                      <Typography variant="label">
                        {t(locale, "connect.reopenApp")}
                      </Typography>
                    </Button>
                  )}
                  <Button
                    size="action" className="h-[60px] text-[19px] font-extrabold"
                    variant="outline"
                    onClick={() => void handleTryOther()}
                    disabled={busy}
                  >
                    <img src={otherLogoDark} alt="" className="size-6 object-contain" />
                    <Typography variant="label">
                      {t(
                        locale,
                        otherProvider === "traccar"
                          ? "connect.tryTraccar"
                          : "connect.tryOwnTracks",
                      )}
                    </Typography>
                  </Button>
                </>
              ) : (
                payload.secondaryAction?.type === "deeplink" &&
                payload.secondaryAction.url && (
                  <Button
                    size="action" className="h-[60px] text-[19px] font-extrabold"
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
                )
              )}
            </>
          ) : !hasStartedTicket ? (
            <>
              <Button size="action" className="h-[60px] text-[19px] font-extrabold" disabled>
                <Typography variant="label">{t(locale, "connect.connectCta")}</Typography>
              </Button>
              <Typography variant="caption" className="text-center text-muted-foreground">
                {hasOpenTicket ? t(locale, "connect.noWindow") : t(locale, "connect.noTasks")}
              </Typography>
            </>
          ) : (
            <>
              <Button size="action" className="h-[60px] text-[19px] font-extrabold" onClick={() => void handleConnect()} disabled={busy}>
                {busy ? (
                  <Loader2 className="size-5 animate-spin" aria-hidden />
                ) : (
                  <img src={currentLogo} alt="" className="size-6 object-contain" />
                )}
                <Typography variant="label">
                  {t(
                    locale,
                    selectedProvider === "traccar"
                      ? "connect.withTraccar"
                      : "connect.withOwnTracks",
                  )}
                </Typography>
              </Button>
              {stopped && (
                <Typography variant="caption" className="text-center text-muted-foreground">
                  {t(locale, "assignments.sharingStopped")}
                </Typography>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
