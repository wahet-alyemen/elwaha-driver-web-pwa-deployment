import { cookies } from "next/headers";

// Driver-scoped cookie names: localhost is shared across repos during dev
// (cookies ignore ports), so the generic access_token/refresh_token names
// from waha-customer would clash on one test phone.
export const ACCESS_TOKEN_COOKIE = "waha_driver_access";
export const REFRESH_TOKEN_COOKIE = "waha_driver_refresh";
export const LOCALE_COOKIE = "waha-driver-locale";

const isProd = process.env.NODE_ENV === "production";
const DEFAULT_ACCESS_TTL_SECONDS = 15 * 60;
const REFRESH_TTL_SECONDS = 60 * 60 * 24 * 30; // 30 days, mirrors backend rotation

function decodeJwtExpirySeconds(token: string): number {
  try {
    const payloadB64 = token.split(".")[1];
    const payload = JSON.parse(Buffer.from(payloadB64, "base64url").toString("utf8")) as {
      exp?: number;
    };
    if (!payload.exp) return DEFAULT_ACCESS_TTL_SECONDS;
    const remaining = payload.exp - Math.floor(Date.now() / 1000);
    return remaining > 0 ? remaining : DEFAULT_ACCESS_TTL_SECONDS;
  } catch {
    return DEFAULT_ACCESS_TTL_SECONDS;
  }
}

export async function setAuthCookies(accessToken: string, refreshToken: string) {
  const store = await cookies();
  store.set(ACCESS_TOKEN_COOKIE, accessToken, {
    httpOnly: true,
    secure: isProd,
    sameSite: "lax",
    path: "/",
    maxAge: decodeJwtExpirySeconds(accessToken),
  });
  store.set(REFRESH_TOKEN_COOKIE, refreshToken, {
    httpOnly: true,
    secure: isProd,
    sameSite: "strict",
    path: "/",
    maxAge: REFRESH_TTL_SECONDS,
  });
}

export async function clearAuthCookies() {
  const store = await cookies();
  store.delete(ACCESS_TOKEN_COOKIE);
  store.delete(REFRESH_TOKEN_COOKIE);
}

export async function getAccessToken() {
  return (await cookies()).get(ACCESS_TOKEN_COOKIE)?.value;
}

export async function getRefreshToken() {
  return (await cookies()).get(REFRESH_TOKEN_COOKIE)?.value;
}
