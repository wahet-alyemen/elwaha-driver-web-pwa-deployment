// Server-side driver API calls (D1/D2/D4/D5/D8). Runs in RSCs and
// server actions only — tokens stay in httpOnly cookies.
import { authFetch, authFetchJson } from "@/lib/api/api-client";
import type { ClientHints } from "./client-hints";
import type { DriverFeed, ProofInput } from "./types";

export function listMine(): Promise<DriverFeed> {
  return authFetchJson<DriverFeed>("/delivery/me/assignments");
}

export function pickupTicket(
  assignmentId: string,
): Promise<unknown> {
  return authFetchJson(`/delivery/assignments/${assignmentId}/pickup`, {
    method: "POST",
  });
}

export function deliverTicket(
  assignmentId: string,
  proof?: ProofInput,
): Promise<unknown> {
  return authFetchJson(`/delivery/assignments/${assignmentId}/deliver`, {
    method: "POST",
    body: JSON.stringify(proof ? { proof } : {}),
  });
}

export function failTicket(
  assignmentId: string,
  failureReason: string,
  failureNote?: string,
  proof?: ProofInput,
): Promise<unknown> {
  return authFetchJson(`/delivery/assignments/${assignmentId}/fail`, {
    method: "POST",
    body: JSON.stringify({
      failureReason,
      ...(failureNote ? { failureNote } : {}),
      ...(proof ? { proof } : {}),
    }),
  });
}

/**
 * Generic D6 payload (Flow B): the server resolves the provider toolbox and
 * tells the client WHAT to open/install/show. The PWA renders these fields
 * blindly — it never branches on `provider`.
 */
export interface LinkPayload {
  provider: string;
  primaryAction: { type: "deeplink" | "native" | "none"; url?: string };
  /**
   * Optional second tap after the config import (e.g. Traccar Start —
   * import alone does not begin sending). `labelKey` is an i18n key.
   */
  secondaryAction?: {
    type: "deeplink" | "native" | "none";
    url?: string;
    labelKey?: string;
  };
  storeLinks: { android?: string; ios?: string };
  /** i18n keys rendered by the guide (e.g. `connect.provider.owntracks.*`). */
  steps: string[];
  /**
   * Copyable manual-entry fallback (shown only on link-missed / failed),
   * e.g. Traccar Server URL + Device ID. `labelKey` is an i18n key.
   */
  manualSetup?: { fields: { labelKey: string; value: string }[] };
  expiresAt: string;
}

/** Guide payload without issuing: same rendering inputs, no token/bump. */
export interface SetupPayload {
  provider: string;
  storeLinks: { android?: string; ios?: string };
  steps: string[];
}

export interface ConnectionStatus {
  /** Authoritative three-state: stopped > connected > not_connected. */
  state: "connected" | "not_connected" | "stopped";
  /** True when the backend quiet-stop flag is set. */
  stopped: boolean;
  connected: boolean;
  lastAcceptedAt: string | null;
  /** Current backend token version (stale-payload detection). */
  trackingTokenVersion: number;
  /** Issue stamp of the current token version (ISO), null if never issued. */
  lastLinkIssuedAt: string | null;
  /** First ≤ceiling authenticated ping this issue round (ISO) or null. */
  firstContactAt: string | null;
  firstContactAccuracy: number | null;
  /** Contact ceiling echoed by the backend (metres). */
  contactCeiling: number;
  // Phone heartbeat: bumped on every ping that passed credentials —
  // stored or discarded. Lets the poller distinguish "phone silent
  // (import pending / app dead)" from "phone talking but weak fix".
  lastAttemptAt: string | null;
  lastAttemptAccuracy: number | null;
}

// D6: 409 NO_ACTIVE_WINDOW when no started ticket — caller decides.
// Hints are optional device facts; missing hint resolves server-side to the
// env default provider. Disallowed hint → 400 PROVIDER_NOT_ALLOWED.
export function issueLink(hints?: ClientHints): Promise<LinkPayload> {
  return authFetchJson<LinkPayload>("/delivery/tracking/link", {
    method: "POST",
    body: JSON.stringify(hints ?? {}),
  });
}

// Guide payload (no token minted, no version bumped).
export function getSetup(provider?: string): Promise<SetupPayload> {
  const qs = provider ? `?provider=${encodeURIComponent(provider)}` : "";
  return authFetchJson<SetupPayload>(`/delivery/tracking/setup${qs}`);
}

// D7 (nested): liveness of the driver's own link. Baseline lives on the
// server (lastLinkIssuedAt) — no since param, no phone-clock skew.
export function connectionStatus(): Promise<ConnectionStatus> {
  return authFetchJson<ConnectionStatus>("/delivery/tracking/link/status");
}

// D8: 204, no body — no JSON to parse.
export async function stopSharing(): Promise<void> {
  await authFetch("/delivery/tracking/link", { method: "DELETE" });
}

// Full setup nuke: bump version (all imported configs die), clear stamps.
export function resetLink(): Promise<{ trackingTokenVersion: number }> {
  return authFetchJson<{ trackingTokenVersion: number }>(
    "/delivery/tracking/link/reset",
    { method: "POST", body: JSON.stringify({}) },
  );
}
