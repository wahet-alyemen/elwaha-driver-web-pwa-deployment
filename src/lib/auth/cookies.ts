import { cookies } from "next/headers";
import {
  ACCESS_TOKEN_COOKIE,
  DEFAULT_ACCESS_TTL_S,
  REFRESH_TOKEN_COOKIE,
  REFRESH_TTL_S,
  jwtExpiry,
} from "./constants";

// Auth cookie names live in constants.ts (the proxy needs them too).
export { ACCESS_TOKEN_COOKIE, REFRESH_TOKEN_COOKIE };
export const LOCALE_COOKIE = "waha-driver-locale";

const isProd = process.env.NODE_ENV === "production";

function remainingSeconds(token: string): number {
  const exp = jwtExpiry(token);
  if (exp === null) return DEFAULT_ACCESS_TTL_S;
  const remaining = exp - Math.floor(Date.now() / 1000);
  return remaining > 0 ? remaining : DEFAULT_ACCESS_TTL_S;
}

export async function setAuthCookies(accessToken: string, refreshToken: string) {
  const store = await cookies();
  store.set(ACCESS_TOKEN_COOKIE, accessToken, {
    httpOnly: true,
    secure: isProd,
    sameSite: "lax",
    path: "/",
    maxAge: remainingSeconds(accessToken),
  });
  store.set(REFRESH_TOKEN_COOKIE, refreshToken, {
    httpOnly: true,
    secure: isProd,
    sameSite: "strict",
    path: "/",
    maxAge: REFRESH_TTL_S,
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
