// The single refresh function for the driver app. Policy: docs/shared/SESSION_POLICY.md.
//
// Callers: src/proxy.ts (page loads, RSC requests, Server Action POSTs) and
// src/lib/auth/refresh.ts (Server Action retry). Nothing else calls the backend
// refresh endpoint.
//
// This function never writes cookies. It returns an outcome and the caller
// persists it: the proxy sets Set-Cookie on its response, an action calls
// cookies().set().
//
// Single-flight: concurrent callers holding the same refresh token share one
// backend request. The map lives on globalThis because Next can bundle the
// proxy and the Server Actions separately, and each bundle would otherwise get
// its own map. Races that still get through (other tabs, other server
// instances) are covered by the backend grace window.

import { API_BASE_URL } from "@/lib/api/config";

export type RotationOutcome =
  | { status: "ok"; accessToken: string; refreshToken: string }
  /** Backend rejected the refresh token: logged out, or reuse after grace. */
  | { status: "unauthorized" }
  /** Network error, 5xx, or a malformed body. Transient: keep the cookies. */
  | { status: "unavailable" };

type TokenPair = { accessToken?: string; refreshToken?: string };

const MAX_INFLIGHT = 50;
const globalForRotation = globalThis as typeof globalThis & {
  __wahaDriverRotations?: Map<string, Promise<RotationOutcome>>;
};
const inflight = (globalForRotation.__wahaDriverRotations ??= new Map());

export function rotateSession(refreshToken: string): Promise<RotationOutcome> {
  const existing = inflight.get(refreshToken);
  if (existing) return existing;

  const task: Promise<RotationOutcome> = requestRotation(refreshToken).finally(() => {
    if (inflight.get(refreshToken) === task) inflight.delete(refreshToken);
  });
  // Entries live for one round trip only; this cap is a leak guard.
  if (inflight.size >= MAX_INFLIGHT) inflight.clear();
  inflight.set(refreshToken, task);
  return task;
}

async function requestRotation(refreshToken: string): Promise<RotationOutcome> {
  let res: Response;
  try {
    res = await fetch(`${API_BASE_URL}/auth/refresh`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      cache: "no-store",
      body: JSON.stringify({ refreshToken }),
    });
  } catch {
    return { status: "unavailable" };
  }
  if (res.status === 401) return { status: "unauthorized" };
  if (!res.ok) return { status: "unavailable" };

  const json = (await res.json().catch(() => null)) as
    | ({ data?: TokenPair } & TokenPair)
    | null;
  const pair = json?.data ?? json;
  if (!pair?.accessToken || !pair?.refreshToken) return { status: "unavailable" };
  return { status: "ok", accessToken: pair.accessToken, refreshToken: pair.refreshToken };
}
