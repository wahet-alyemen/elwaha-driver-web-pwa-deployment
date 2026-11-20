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
}

export interface ConnectionStatus {
  connected: boolean;
  lastAcceptedAt: string | null;
}

// D6: 409 NO_ACTIVE_WINDOW when no started ticket — caller decides.
export function issueLink(): Promise<TrackingLink> {
  return authFetchJson<TrackingLink>("/delivery/tracking/link", {
    method: "POST",
  });
}

// D7 (nested): liveness of the driver's own link.
export function connectionStatus(sinceIso: string): Promise<ConnectionStatus> {
  return authFetchJson<ConnectionStatus>(
    `/delivery/tracking/link/status?since=${encodeURIComponent(sinceIso)}`,
  );
}

// D8: 204, no body — no JSON to parse.
export async function stopSharing(): Promise<void> {
  await authFetch("/delivery/tracking/link", { method: "DELETE" });
}
