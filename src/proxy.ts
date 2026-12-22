// Edge session proxy (Next 16 `proxy.ts`). Policy: docs/shared/SESSION_POLICY.md.
//
// Every browser-initiated request (page loads, RSC requests, Server Action
// POSTs) passes through here before render. When the access token is close to
// expiry, the proxy rotates it through rotateSession() and returns the new pair
// as Set-Cookie. The same response also puts the new pair into the request
// headers, so the page or action handling this request sees the fresh token.
//
// Refresh lives here and in Server Action retries (lib/auth/refresh.ts), never
// in render code: Next does not support setting cookies during render.

import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import {
  ACCESS_TOKEN_COOKIE,
  DEFAULT_ACCESS_TTL_S,
  REFRESH_MARGIN_S,
  REFRESH_TOKEN_COOKIE,
  REFRESH_TTL_S,
  jwtExpiry,
} from "@/lib/auth/constants";
import { rotateSession } from "@/lib/auth/rotate";

/**
 * Merge fresh auth values into the incoming Cookie header, preserving every
 * other cookie (locale, etc.). Downstream code reads this header, so the same
 * request that triggered the rotation already sees the fresh tokens.
 */
function withFreshAuthCookies(
  request: NextRequest,
  accessToken: string,
  refreshToken: string,
): string {
  const parts =
    request.headers
      .get("cookie")
      ?.split(";")
      .map((p) => p.trim())
      .filter(
        (p) =>
          p &&
          !p.startsWith(`${ACCESS_TOKEN_COOKIE}=`) &&
          !p.startsWith(`${REFRESH_TOKEN_COOKIE}=`),
      ) ?? [];
  parts.push(`${ACCESS_TOKEN_COOKIE}=${accessToken}`);
  parts.push(`${REFRESH_TOKEN_COOKIE}=${refreshToken}`);
  return parts.join("; ");
}

export async function proxy(request: NextRequest) {
  const access = request.cookies.get(ACCESS_TOKEN_COOKIE)?.value;
  const refresh = request.cookies.get(REFRESH_TOKEN_COOKIE)?.value;

  // No session at all — pages handle the login redirect themselves.
  if (!refresh) return NextResponse.next();

  const now = Math.floor(Date.now() / 1000);
  const exp = access ? jwtExpiry(access) : null;

  // Fresh access token — nothing to do.
  if (exp !== null && exp - now > REFRESH_MARGIN_S) {
    return NextResponse.next();
  }

  // Missing, unreadable, expiring or expired access token: rotate now.
  const outcome = await rotateSession(refresh);

  if (outcome.status === "unauthorized") {
    // The backend rejected the refresh token: logged out, or reuse after the
    // grace window. Clear the cookies so the user is sent to login.
    const gone = NextResponse.next();
    gone.cookies.delete(ACCESS_TOKEN_COOKIE);
    gone.cookies.delete(REFRESH_TOKEN_COOKIE);
    return gone;
  }
  if (outcome.status === "unavailable") {
    // Transient (backend down, 5xx, malformed). Keep the cookies; the page
    // shows BACKEND_UNREACHABLE and the next request retries.
    return NextResponse.next();
  }

  const outHeaders = new Headers(request.headers);
  outHeaders.set(
    "cookie",
    withFreshAuthCookies(request, outcome.accessToken, outcome.refreshToken),
  );
  const out = NextResponse.next({ request: { headers: outHeaders } });

  const remaining = jwtExpiry(outcome.accessToken);
  const accessMaxAge =
    remaining !== null ? Math.max(remaining - now, 60) : DEFAULT_ACCESS_TTL_S;
  const secure = process.env.NODE_ENV === "production";
  out.cookies.set(ACCESS_TOKEN_COOKIE, outcome.accessToken, {
    httpOnly: true,
    secure,
    sameSite: "lax",
    path: "/",
    maxAge: accessMaxAge,
  });
  out.cookies.set(REFRESH_TOKEN_COOKIE, outcome.refreshToken, {
    httpOnly: true,
    secure,
    sameSite: "strict",
    path: "/",
    maxAge: REFRESH_TTL_S,
  });
  return out;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|icons|favicon.ico|manifest.webmanifest|sw.js|.*\\.(?:png|jpg|jpeg|svg|ico|webmanifest)$).*)",
  ],
};
