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

// D8: 204, no body — no JSON to parse.
export async function stopSharing(): Promise<void> {
  await authFetch("/delivery/tracking/link", { method: "DELETE" });
}
