// Session constants for the driver app. Policy: docs/shared/SESSION_POLICY.md.
//
// Imported by src/proxy.ts, so this file must not import next/headers: the
// proxy cannot use the cookies() API.

// Driver-scoped names: localhost ignores ports, so generic names would clash
// with waha-customer on the same machine during development.
export const ACCESS_TOKEN_COOKIE = "waha_driver_access";
export const REFRESH_TOKEN_COOKIE = "waha_driver_refresh";

/** Refresh when the access token has fewer seconds left than this. */
export const REFRESH_MARGIN_S = 120;
/** Fallback access TTL when a JWT cannot be decoded. */
export const DEFAULT_ACCESS_TTL_S = 15 * 60;
/** Mirrors backend REFRESH_TTL_DAYS (30). */
export const REFRESH_TTL_S = 60 * 60 * 24 * 30;

/** Absolute `exp` (seconds since epoch) of a JWT, or null when unreadable. */
export function jwtExpiry(token: string): number | null {
  try {
    const part = token.split(".")[1];
    if (!part) return null;
    const json = JSON.parse(
      atob(part.replace(/-/g, "+").replace(/_/g, "/")),
    ) as { exp?: unknown };
    return typeof json.exp === "number" ? json.exp : null;
  } catch {
    return null;
  }
}
