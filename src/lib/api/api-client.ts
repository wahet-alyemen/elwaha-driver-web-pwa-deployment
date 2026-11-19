export { ApiError } from "./errors";
import { ApiError, parseErrorResponse } from "./errors";

import { API_BASE_URL } from "./config";
import {
  getAccessToken,
  getRefreshToken,
  setAuthCookies,
  clearAuthCookies,
} from "@/lib/auth/cookies";

// Server-side backend client — the driver port of the customer api-client.
// Runs in RSCs and server actions only: tokens never reach phone JS.
// Driver doors are ownership-scoped, so no X-Branch-Id header is sent.

// Single-flight refresh: parallel RSCs hitting 401 race on the same
// single-use refresh cookie. Dedupe so only one rotation call happens;
// retry once in case a concurrent process already rotated.
let inFlightRefresh: Promise<string | null> | null = null;

async function tryRefresh(): Promise<string | null> {
  const refreshToken = await getRefreshToken();
  if (!refreshToken) return null;

  try {
    const res = await fetch(`${API_BASE_URL}/auth/refresh`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      cache: "no-store",
      body: JSON.stringify({ refreshToken }),
    });
    if (!res.ok) return null;
    const json = await res.json();
    const data = json.data ?? json;
    await setAuthCookies(data.accessToken, data.refreshToken);
    return data.accessToken as string;
  } catch {
    return null;
  }
}

export async function attemptRefresh(): Promise<string | null> {
  if (inFlightRefresh) return inFlightRefresh;

  inFlightRefresh = (async () => {
    const first = await tryRefresh();
    if (first) return first;
    return tryRefresh();
  })();

  try {
    const token = await inFlightRefresh;
    if (!token) await clearAuthCookies();
    return token;
  } finally {
    inFlightRefresh = null;
  }
}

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

  if (res.status === 401) {
    const newToken = await attemptRefresh();
    if (newToken) {
      try {
        res = await doFetch(newToken);
      } catch {
        throw new ApiError(503, "Backend unavailable", "BACKEND_UNREACHABLE");
      }
    }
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
