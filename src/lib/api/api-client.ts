export { ApiError } from "./errors";
import { ApiError, parseErrorResponse } from "./errors";

import { API_BASE_URL } from "./config";
import { getAccessToken } from "@/lib/auth/cookies";

// Server-side backend client — the driver port of the customer api-client.
// Runs in RSCs and server actions only: tokens never reach phone JS.
// Driver doors are ownership-scoped, so no X-Branch-Id header is sent.
//
// Never refreshes. Refresh is owned by the proxy (src/proxy.ts) and by Server
// Action retries (lib/auth/refresh.ts), both through rotateSession() in
// lib/auth/rotate.ts. Policy: docs/shared/SESSION_POLICY.md. Render code cannot
// set cookies, so a refresh from here would consume the refresh token and lose
// the new pair. A 401 here means the proxy already tried to refresh and failed,
// so treat it as logged out.

export async function authFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const accessToken = await getAccessToken();

  const doFetch = (token?: string) =>
    fetch(`${API_BASE_URL}${path}`, {
      ...init,
      cache: "no-store",
      headers: {
        "Content-Type": "application/json",
        ...(init.headers ?? {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
    });

  let res: Response;
  try {
    res = await doFetch(accessToken);
  } catch {
    throw new ApiError(503, "Backend unreachable", "BACKEND_UNREACHABLE");
  }

  if (!res.ok) {
    if (res.status === 502 || res.status === 503 || res.status === 504) {
      throw new ApiError(res.status, "Backend unavailable", "BACKEND_UNREACHABLE");
    }
    throw await parseErrorResponse(res);
  }

  return res;
}

// Convenience JSON wrapper for RSC data reads.
export async function authFetchJson<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await authFetch(path, init);
  const json = await res.json();
  return (json.data ?? json) as T;
}
