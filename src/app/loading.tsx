import { cookies } from "next/headers";
import { Loader2 } from "lucide-react";
import { LOCALE_COOKIE } from "@/lib/auth/cookies";
import { DEFAULT_LOCALE, type Locale } from "@/i18n";
import { t } from "@/i18n";
import { Typography } from "@/components/ui/typography";

// App Router loading convention: instant skeleton for every segment
// navigation (no client JS needed). Locale-aware via the locale cookie.
export default async function Loading() {
  const cookieLocale = (await cookies()).get(LOCALE_COOKIE)?.value;
  const locale: Locale =
    cookieLocale === "en" || cookieLocale === "ar"
      ? cookieLocale
      : DEFAULT_LOCALE;

  return (
    <div
      className="flex min-h-[60vh] flex-col items-center justify-center gap-4"
      role="status"
      aria-live="polite"
      aria-busy="true"
    >
      <Loader2 className="size-8 animate-spin text-muted-foreground" aria-hidden />
      <Typography variant="h2">{t(locale, "app.name")}</Typography>
      <Typography variant="body-sm" className="text-muted-foreground">
        {t(locale, "common.loading")}
      </Typography>
      <div className="flex w-full flex-col gap-3" aria-hidden>
        <div className="h-16 animate-pulse rounded-xl border border-border bg-card" />
        <div className="h-24 animate-pulse rounded-xl border border-border bg-card" />
        <div className="h-14 animate-pulse rounded-xl border border-border bg-card" />
      </div>
    </div>
  );
}
