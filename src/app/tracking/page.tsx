import { Suspense } from "react";
import { redirect } from "next/navigation";
import { Card, CardContent } from "@/components/ui/card";
import { Typography } from "@/components/ui/typography";
import { BellButton } from "@/components/bell-button";
import { LanguageToggle } from "@/components/language-toggle";
import { RefreshButton } from "@/components/refresh-button";
import { getLocale } from "@/lib/auth/actions";
import { getSessionUser } from "@/lib/auth/session";
import { t } from "@/i18n";

// Tracking skeleton: status card + guide land fully in Chunk 3
// (OwnTracks connect). This route gives the tab bar its destination now.
export default function TrackingPage() {
  return (
    <Suspense>
      <TrackingContent />
    </Suspense>
  );
}

async function TrackingContent() {
  const locale = await getLocale();
  const session = await getSessionUser().catch(() => null);
  if (!session) redirect("/login");

  return (
    <div className="flex flex-col gap-4">
      <header className="flex items-center justify-between gap-3">
        <Typography variant="h2">{t(locale, "connect.title")}</Typography>
        <div className="flex items-center gap-1">
          <RefreshButton locale={locale} />
          <BellButton locale={locale} />
          <LanguageToggle locale={locale} />
        </div>
      </header>

      <Card>
        <CardContent className="flex flex-col gap-2">
          <Typography variant="body-sm" className="text-muted-foreground">
            {t(locale, "connect.soon")}
          </Typography>
        </CardContent>
      </Card>

      <details className="rounded-xl border border-border bg-card p-4">
        <summary className="cursor-pointer">
          <Typography variant="label">{t(locale, "connect.guideTitle")}</Typography>
        </summary>
        <ol className="mt-3 flex flex-col gap-2">
          {[
            t(locale, "connect.guideStep1"),
            t(locale, "connect.guideStep2"),
            t(locale, "connect.guideStep3"),
            t(locale, "connect.guideStep4"),
          ].map((step, i) => (
            <li key={i} className="flex items-start gap-3">
              <span
                aria-hidden
                className="flex size-6 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-bold text-primary-foreground"
              >
                {i + 1}
              </span>
              <Typography variant="body-sm">{step}</Typography>
            </li>
          ))}
        </ol>
      </details>
    </div>
  );
}
