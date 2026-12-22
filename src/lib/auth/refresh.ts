// Server Action retry. Policy: docs/shared/SESSION_POLICY.md.
//
// Used only by Server Actions, which can write cookies. A backend 401 inside an
// action can happen when the access token expired after the proxy check (idle
// phone, clock skew). This retries once after rotating, through the same
// rotateSession() the proxy uses. Never call this from render code: Next does
// not support setting cookies during render.

import { ApiError } from "@/lib/api/errors";
import { getRefreshToken, setAuthCookies } from "./cookies";
import { rotateSession } from "./rotate";

// Run fn. On a backend 401, rotate once (shared with concurrent callers) and
// retry fn a single time. Rethrows the original error when rotation fails or
// the retry still returns 401.
export async function withSessionRetry<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (e) {
    if (!(e instanceof ApiError) || e.statusCode !== 401) throw e;
    const refresh = await getRefreshToken();
    if (!refresh) throw e;
    const outcome = await rotateSession(refresh);
    if (outcome.status !== "ok") throw e;
    await setAuthCookies(outcome.accessToken, outcome.refreshToken);
    return await fn();
  }
}
