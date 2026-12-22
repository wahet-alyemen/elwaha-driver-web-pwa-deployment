import { Suspense } from "react";
import { redirect } from "next/navigation";
import Link from "next/link";
import { CheckCircle2, ChevronLeft, ChevronRight, XCircle } from "lucide-react";
import { Typography } from "@/components/ui/typography";
import { ErrorAlert } from "@/components/error-alert";
import { getLocale } from "@/lib/auth/actions";
import { getSessionUser } from "@/lib/auth/session";
import { listMine } from "@/lib/delivery/service";
import { ApiError } from "@/lib/api/errors";
import type { DriverTicket } from "@/lib/delivery/types";
import type { Locale } from "@/i18n";
import { t } from "@/i18n";
import { fmtTime } from "@/lib/fmt";
import { cn } from "@/lib/utils";

// RSC: full closed-orders history from D1 `recent` (last 20).
//
// The screen is a report, not a queue: outcome summary up top, then day
// groups, then rows whose outcome tile is icon+color (never color alone)
// and failed rows carry why it failed — from ticket.failureReason via
// the existing fail.* keys, with failureNote appended when present.
export default function HistoryPage() {
  return (
    <Suspense>
      <HistoryContent />
    </Suspense>
  );
}

function groupOf(endedAt: string | null): "today" | "yesterday" | "older" {
  if (!endedAt) return "older";
  const d = new Date(endedAt);
  const now = new Date();
  const day = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((day(now) - day(d)) / 86_400_000);
  return diff <= 0 ? "today" : diff === 1 ? "yesterday" : "older";
}

function dayLabel(group: "today" | "yesterday" | "older", locale: Locale): string {
  return group === "today"
    ? t(locale, "history.today")
    : group === "yesterday"
      ? t(locale, "history.yesterday")
      : t(locale, "history.older");
}

function HistoryRow({ ticket, locale }: { ticket: DriverTicket; locale: Locale }) {
  const failed = ticket.order.status === "FAILED";
  const delivered = ticket.order.status === "DELIVERED";
  const Chevron = locale === "ar" ? ChevronLeft : ChevronRight;
  const failureText = ticket.failureReason
    ? [t(locale, `fail.${ticket.failureReason}`), ticket.failureNote].filter(Boolean).join(" — ")
    : null;
  return (
    <Link
      href={`/tasks/${ticket.id}`}
      className={cn(
        "flex items-center gap-3 rounded-xl border bg-card p-4",
        failed ? "border-destructive/40" : "border-border",
      )}
    >
      <span
        className={cn(
          "flex size-11 shrink-0 items-center justify-center rounded-xl",
          delivered ? "bg-success text-success-foreground" : "bg-destructive text-destructive-foreground",
        )}
      >
        {delivered ? (
          <CheckCircle2 className="size-5.5" aria-hidden />
        ) : (
          <XCircle className="size-5.5" aria-hidden />
        )}
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <div className="flex items-baseline justify-between gap-2">
          <Typography variant="body-sm" className="font-bold" dir="ltr">
            #{ticket.order.orderNumber}
          </Typography>
          <Typography variant="caption" dir="ltr">
            {fmtTime(locale, ticket.endedAt)}
          </Typography>
        </div>
        <Typography variant="caption" className="truncate">
          {ticket.order.addressLine || branchOf(ticket, locale) || "—"}
        </Typography>
        {failed && failureText && (
          <span className="inline-flex w-fit items-center rounded-full border border-destructive/40 bg-destructive/10 px-2.5 py-0.5 text-[0.8125rem] font-bold text-destructive">
            {failureText}
          </span>
        )}
      </div>
      <Chevron className="size-4 shrink-0 text-muted-foreground" aria-hidden />
    </Link>
  );
}

function branchOf(ticket: DriverTicket, locale: Locale): string | null {
  return locale === "ar" ? ticket.order.branchName_ar : ticket.order.branchName_en;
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
  const digits = (n: number) => n.toLocaleString(locale === "ar" ? "ar-EG" : "en-GB");
  const deliveredCount = closed.filter((x) => x.order.status === "DELIVERED").length;
  const failedCount = closed.filter((x) => x.order.status === "FAILED").length;

  const groups: Array<{ key: "today" | "yesterday" | "older"; items: DriverTicket[] }> = [
    { key: "today", items: [] },
    { key: "yesterday", items: [] },
    { key: "older", items: [] },
  ];
  for (const ticket of closed) {
    groups.find((g) => g.key === groupOf(ticket.endedAt))!.items.push(ticket);
  }

  return (
    <div className="flex flex-col gap-4">
      <header className="flex items-center justify-between gap-3">
        <div className="flex flex-col">
          <Typography variant="h2">{t(locale, "history.title")}</Typography>
          <Typography variant="caption">{t(locale, "history.subtitle")}</Typography>
        </div>
      </header>

      <div className="flex gap-2.5">
        <div className="flex flex-1 flex-col gap-0.5 rounded-xl border-2 border-success bg-card p-3.5">
          <Typography variant="h2" className="font-extrabold text-success">
            {digits(deliveredCount)}
          </Typography>
          <Typography variant="caption" className="font-bold">
            {t(locale, "history.sumDelivered")}
          </Typography>
        </div>
        <div className="flex flex-1 flex-col gap-0.5 rounded-xl border-2 border-destructive bg-card p-3.5">
          <Typography variant="h2" className="font-extrabold text-destructive">
            {digits(failedCount)}
          </Typography>
          <Typography variant="caption" className="font-bold">
            {t(locale, "history.sumFailed")}
          </Typography>
        </div>
      </div>

      {closed.length === 0 ? (
        <Typography variant="body" className="text-muted-foreground">
          {t(locale, "history.empty")}
        </Typography>
      ) : (
        groups
          .filter((g) => g.items.length > 0)
          .map((g) => (
            <div key={g.key} className="flex flex-col gap-2.5">
              <div className="flex items-center justify-between">
                <Typography variant="body-sm" className="font-extrabold">
                  {dayLabel(g.key, locale)}
                </Typography>
                <Typography variant="caption">
                  {digits(g.items.length)} {t(locale, "history.ordersCount")}
                </Typography>
              </div>
              <div className="flex flex-col gap-2.5">
                {g.items.map((ticket) => (
                  <HistoryRow key={ticket.id} ticket={ticket} locale={locale} />
                ))}
              </div>
            </div>
          ))
      )}
    </div>
  );
}
