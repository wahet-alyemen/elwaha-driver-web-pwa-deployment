import { Suspense } from "react";
import { redirect } from "next/navigation";
import { LoginForm } from "@/components/login-form";
import { LanguageToggle } from "@/components/language-toggle";
import { ErrorAlert } from "@/components/error-alert";
import { getLocale } from "@/lib/auth/actions";
import { getSessionUser } from "@/lib/auth/session";
import { t } from "@/i18n";

// RSC: already signed in → home. Form island posts to the login action.
// ?reason=expired surfaces when a live session died (backend 401), so the
// driver knows why they are seeing login again.
export default function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ reason?: string }>;
}) {
  return (
    <Suspense>
      <LoginContent searchParams={searchParams} />
    </Suspense>
  );
}

async function LoginContent({
  searchParams,
}: {
  searchParams: Promise<{ reason?: string }>;
}) {
  const { reason } = await searchParams;
  const locale = await getLocale();
  const session = await getSessionUser().catch(() => null);
  if (session) redirect("/");

  return (
    <div className="flex flex-col gap-4">
      <div className="flex justify-end">
        <LanguageToggle locale={locale} />
      </div>
      {reason === "expired" && (
        <ErrorAlert error={t(locale, "errors.SESSION_EXPIRED")} variant="warning" />
      )}
      <LoginForm locale={locale} />
    </div>
  );
}
