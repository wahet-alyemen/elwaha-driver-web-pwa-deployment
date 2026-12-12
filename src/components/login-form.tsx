"use client";

import { useActionState, useState } from "react";
import { Eye, EyeOff, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Typography } from "@/components/ui/typography";
import { ErrorAlert } from "@/components/error-alert";
import { login, type ActionResult } from "@/lib/auth/actions";
import type { Locale } from "@/i18n";
import { t, tErrorCode } from "@/i18n";

const initialState: ActionResult = { ok: true };

// Client island: form state + submit only. Tokens stay server-side —
// the action sets httpOnly cookies and redirects on success.
export function LoginForm({ locale }: { locale: Locale }) {
  const [state, formAction, pending] = useActionState(login, initialState);
  const [showPassword, setShowPassword] = useState(false);

  // Never leak raw backend English: unknown codes still resolve to a
  // localized message via tErrorCode (falls back to errors.UNKNOWN).
  const errorMessage = !state.ok ? tErrorCode(locale, state.code) : null;

  return (
    <div className="flex min-h-[70vh] flex-col justify-end gap-4">
      <div className="flex flex-col gap-1">
        <Typography variant="h1">{t(locale, "app.name")}</Typography>
        <Typography variant="body-sm" className="text-muted-foreground">
          {t(locale, "auth.subtitle")}
        </Typography>
      </div>

      {errorMessage && (
        <ErrorAlert
          error={errorMessage}
          variant={state.code === "BACKEND_UNREACHABLE" ? "warning" : "destructive"}
        />
      )}

      <Card>
        <CardContent className="flex flex-col gap-4 pt-4">
          <Typography variant="h2">{t(locale, "auth.title")}</Typography>
          <form action={formAction} className="flex flex-col gap-4">
            <div className="flex flex-col gap-2">
              <Label htmlFor="identifier">{t(locale, "auth.phoneLabel")}</Label>
              <Input
                id="identifier"
                name="identifier"
                type="tel"
                inputMode="tel"
                dir="ltr"
                placeholder={t(locale, "auth.phonePlaceholder")}
                required
                autoComplete="tel"
              />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="password">{t(locale, "auth.passwordLabel")}</Label>
              <div className="relative">
                <Input
                  id="password"
                  name="password"
                  type={showPassword ? "text" : "password"}
                  required
                  autoComplete="current-password"
                  className="pe-14"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={
                    showPassword
                      ? t(locale, "auth.hidePassword")
                      : t(locale, "auth.showPassword")
                  }
                  aria-pressed={showPassword}
                  className="absolute end-1 top-1/2 flex size-(--touch-min) -translate-y-1/2 items-center justify-center rounded-lg text-muted-foreground hover:text-foreground"
                >
                  {showPassword ? <EyeOff className="size-5" /> : <Eye className="size-5" />}
                </button>
              </div>
            </div>
            <Button type="submit" size="action" disabled={pending}>
              {pending && <Loader2 className="size-5 animate-spin" aria-hidden />}
              <Typography variant="label">
                {pending ? t(locale, "auth.signingIn") : t(locale, "auth.submit")}
              </Typography>
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
