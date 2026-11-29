"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { API_BASE_URL } from "@/lib/api/config";
import { ApiError } from "@/lib/api/errors";
import { clearAuthCookies, setAuthCookies, LOCALE_COOKIE, REFRESH_TOKEN_COOKIE } from "./cookies";
import { normalizeToE164 } from "./phone";
import { DEFAULT_LOCALE, LOCALES, type Locale } from "@/i18n";

export interface ActionResult {
  ok: boolean;
  message?: string;
  code?: string;
}

// Login: phone + password → httpOnly cookies. Runs fully on the server;
// the phone browser only posts the form and follows the redirect.
export async function login(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  const identifier = String(formData.get("identifier") ?? "").trim();
  const password = String(formData.get("password") ?? "");

  let normalized: string;
  try {
    normalized = normalizeToE164(identifier);
  } catch (e) {
    return { ok: false, message: (e as Error).message, code: "INVALID_PHONE" };
  }

  let res: Response;
  try {
    res = await fetch(`${API_BASE_URL}/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      cache: "no-store",
      body: JSON.stringify({ identifier: normalized, password }),
    });
  } catch {
    return { ok: false, message: "Backend unreachable", code: "BACKEND_UNREACHABLE" };
  }

  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    return {
      ok: false,
      message: body.message ?? "Login failed",
      code: body.code ?? "LOGIN_FAILED",
    };
  }

  const json = await res.json();
  const data = json.data ?? json;
  await setAuthCookies(data.accessToken, data.refreshToken);
  redirect("/");
}

export async function logout(): Promise<void> {
  const store = await cookies();
  const refreshToken = store.get(REFRESH_TOKEN_COOKIE)?.value;
  if (refreshToken) {
    await fetch(`${API_BASE_URL}/auth/logout`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      cache: "no-store",
      body: JSON.stringify({ refreshToken }),
    }).catch(() => {});
  }
  await clearAuthCookies();
  redirect("/login");
}

export async function setLocale(locale: Locale): Promise<void> {
  const value: Locale = LOCALES.includes(locale) ? locale : DEFAULT_LOCALE;
  (await cookies()).set(LOCALE_COOKIE, value, {
    httpOnly: false,
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
  });
}

export async function getLocale(): Promise<Locale> {
  const value = (await cookies()).get(LOCALE_COOKIE)?.value;
  return value === "en" || value === "ar" ? value : DEFAULT_LOCALE;
}

export type { ApiError };
