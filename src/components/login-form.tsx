"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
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

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t(locale, "auth.title")}</CardTitle>
        <CardDescription>{t(locale, "auth.subtitle")}</CardDescription>
      </CardHeader>
      <CardContent>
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
            <Input
              id="password"
              name="password"
              type="password"
              required
              autoComplete="current-password"
            />
          </div>
          {!state.ok && (
            <ErrorAlert
              error={tErrorCode(locale, state.code) === t(locale, "errors.UNKNOWN") && state.message ? state.message : tErrorCode(locale, state.code)}
            />
          )}
          <Button type="submit" size="action" disabled={pending}>
            <Typography variant="label">
              {pending ? t(locale, "auth.signingIn") : t(locale, "auth.submit")}
            </Typography>
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
