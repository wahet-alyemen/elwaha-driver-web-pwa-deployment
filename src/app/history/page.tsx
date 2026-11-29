import { Suspense } from "react";
import { redirect } from "next/navigation";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Typography } from "@/components/ui/typography";
import { ErrorAlert } from "@/components/error-alert";
import { LanguageToggle } from "@/components/language-toggle";
import { BellButton } from "@/components/bell-button";
import { RefreshButton } from "@/components/refresh-button";
import { getLocale } from "@/lib/auth/actions";
import { getSessionUser } from "@/lib/auth/session";
import { listMine } from "@/lib/delivery/service";
import { ApiError } from "@/lib/api/errors";
import type { DriverTicket } from "@/lib/delivery/types";
import type { Locale } from "@/i18n";
import { t } from "@/i18n";

// RSC: full closed-orders history from D1 `recent` (last 20).
export default function HistoryPage() {
  return (
    <Suspense>
      <HistoryContent />
    </Suspense>
  );
}

function outcomeBadge(orderStatus: string, endedAt: string | null, locale: Locale) {
  if (orderStatus === "DELIVERED") {
    return <Badge variant="success">{t(locale, "history.delivered")}</Badge>;
  }
  if (orderStatus === "FAILED") {
    return <Badge variant="destructive">{t(locale, "history.failed")}</Badge>;
  }
  return <Badge variant="secondary">{t(locale, "status.closed")}</Badge>;
}

function closedTime(endedAt: string | null, locale: Locale) {
  if (!endedAt) return "—";
  try {
    const d = new Date(endedAt);
    return d.toLocaleString(locale === "ar" ? "ar-EG" : "en-GB", {
      hour: "2-digit",
      minute: "2-digit",
      day: "2-digit",
      month: "2-digit",
    });
  } catch {
    return "—";
  }
}

async function HistoryContent() {
  const locale = await getLocale();
  const session = await getSessionUser().catch(() => null);
  if (!session) redirect("/login");

  let feed;
  try {
    feed = await listMine();
  } catch (e) {
    if (e instanceof ApiError && e.statusCode === 401) redirect("/login?reason=expired");
    return <ErrorAlert error={t(locale, "errors.BACKEND_UNREACHABLE")} />;
  }

  const closed: DriverTicket[] = feed.recent;

  return (
    <div className="flex flex-col gap-4">
      <header className="flex items-center justify-between gap-3">
        <Typography variant="h2">{t(locale, "history.title")}</Typography>
        <div className="flex items-center gap-1">
          <RefreshButton locale={locale} />
          <BellButton locale={locale} />
          <LanguageToggle locale={locale} />
        </div>
      </header>

      {closed.length === 0 ? (
        <Typography variant="body" className="text-muted-foreground">
          {t(locale, "history.empty")}
        </Typography>
      ) : (
        <div className="flex flex-col gap-2">
          {closed.map((ticket) => (
            <Link
              key={ticket.id}
              href={`/tasks/${ticket.id}`}
              className="flex min-h-(--touch-min) items-center justify-between gap-3 rounded-lg border border-border bg-card px-4 py-2"
            >
              <Typography variant="body-sm">
                {t(locale, "assignments.order")} #{ticket.order.orderNumber}
              </Typography>
              <span className="flex items-center gap-2" dir="ltr">
                <Typography variant="caption">{closedTime(ticket.endedAt, locale)}</Typography>
                {outcomeBadge(ticket.order.status, ticket.endedAt, locale)}
              </span>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
