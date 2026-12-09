// Server-side driver API calls (D1/D2/D4/D5/D8). Runs in RSCs and
// server actions only — tokens stay in httpOnly cookies.
import { authFetch, authFetchJson } from "@/lib/api/api-client";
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

export interface TrackingLink {
  configUrl: string;
  expiresAt: string;
  /** Raw OwnTracks JSON (backend returns it; used for the .otrc download). */
  config?: Record<string, unknown>;
}

export interface ConnectionStatus {
  connected: boolean;
  lastAcceptedAt: string | null;
  // Phone heartbeat: bumped on every ping that passed credentials —
  // stored or discarded. Lets the poller distinguish "phone silent
  // (import pending / app dead)" from "phone talking but weak fix".
  lastAttemptAt: string | null;
  lastAttemptAccuracy: number | null;
}

// D6: 409 NO_ACTIVE_WINDOW when no started ticket — caller decides.
export function issueLink(): Promise<TrackingLink> {
  return authFetchJson<TrackingLink>("/delivery/tracking/link", {
    method: "POST",
  });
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
