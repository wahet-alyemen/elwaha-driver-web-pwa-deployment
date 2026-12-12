import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, ArrowRight, Bell, CheckCircle2, Info, MapPin, Phone, XCircle } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Typography } from "@/components/ui/typography";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ErrorAlert } from "@/components/error-alert";
import { PickupButton } from "@/components/pickup-button";
import { StopSharingButton } from "@/components/stop-sharing-button";
import { getLocale } from "@/lib/auth/actions";
import { getSessionUser } from "@/lib/auth/session";
import { listMine } from "@/lib/delivery/service";
import { formatEgp } from "@/lib/money";
import { fmtDateTime, fmtTime } from "@/lib/fmt";
import { ApiError } from "@/lib/api/errors";
import type { DriverTicket } from "@/lib/delivery/types";
import type { Locale } from "@/i18n";
import { t } from "@/i18n";
import { cn } from "@/lib/utils";

// RSC detail: ticket resolved from the D1 feed (no extra endpoint).
// Mutations are islands; reads stay server-rendered. The job action
// sits in a fixed bottom bar where the thumb already is.
//
// Layout reads in the driver's decision order: where do I go (address
// hero + building pills + doorman note), what do I do now (state banner
// + fixed action bar), then the money/branch meta last. Closed tickets
// render as a report instead of a job: outcome, why, and the timeline.
export default function TaskPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense>
      <TaskContent params={params} />
    </Suspense>
  );
}

function stateChip(ticket: DriverTicket, locale: Locale) {
  const chipCls = "h-7 gap-1.5 px-3 text-[13px] font-bold";
  if (ticket.state === "Closed") {
    if (ticket.order.status === "FAILED")
      return <Badge variant="destructive" className={chipCls}>{t(locale, "history.failed")}</Badge>;
    if (ticket.order.status === "DELIVERED")
      return <Badge variant="success" className={chipCls}>{t(locale, "history.delivered")}</Badge>;
    return <Badge variant="secondary" className={chipCls}>{t(locale, "status.closed")}</Badge>;
  }
  if (ticket.state === "Started")
    return <Badge variant="info" className={chipCls}>{t(locale, "status.started")}</Badge>;
  return ticket.order.status === "READY_FOR_PICKUP" ? (
    <Badge variant="success" className={chipCls}>{t(locale, "assignments.ready")}</Badge>
  ) : (
    <Badge variant="warning" className={chipCls}>{t(locale, "assignments.preparing")}</Badge>
  );
}

// The 2px state border: same traffic-signal system as the task card.
function addrFrame(ticket: DriverTicket): string {
  if (ticket.state === "Started") return "border-2 border-info";
  if (ticket.state === "Closed") return "border border-border";
  return ticket.order.status === "READY_FOR_PICKUP"
    ? "border-2 border-success"
    : "border-2 border-warning";
}

async function TaskContent({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const locale = await getLocale();
  const session = await getSessionUser().catch(() => null);
  if (!session) redirect("/login");

  let feed;
  try {
    feed = await listMine();
  } catch (e) {
    if (e instanceof ApiError && e.statusCode === 401) redirect("/login?reason=expired");
    return <ErrorAlert error={t(locale, "errors.BACKEND_UNREACHABLE")} variant="warning" />;
  }

  const ticket = [...feed.open, ...feed.recent].find((x) => x.id === id);
  if (!ticket) notFound();

  const rtl = locale === "ar";
  const BackIcon = rtl ? ArrowRight : ArrowLeft;
  const closed = ticket.state === "Closed";
  const failed = closed && ticket.order.status === "FAILED";
  const ready = !closed && ticket.order.status === "READY_FOR_PICKUP";
  const branchName = rtl ? ticket.order.branchName_ar : ticket.order.branchName_en;
  const buildingBits = [ticket.order.buildingNo, ticket.order.floor, ticket.order.apartment].filter(
    Boolean,
  );
  const phoneLast4 = ticket.order.customerPhone?.replace(/\D/g, "").slice(-4);
  const failureLabel = ticket.failureReason
    ? t(locale, `fail.${ticket.failureReason}`)
    : null;
  const failureText = [failureLabel, ticket.failureNote].filter(Boolean).join(" — ") || null;

  return (
    <div className="flex flex-col gap-4 pb-24">
      <header className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <Link
            href="/"
            aria-label={t(locale, "common.back")}
            className="flex size-(--touch-min) shrink-0 items-center justify-center rounded-xl border border-border bg-card"
          >
            <BackIcon className="size-5" />
          </Link>
          <div className="flex min-w-0 flex-col">
            <Typography variant="h3" className="font-bold" dir="ltr">
              {ticket.order.orderNumber}
            </Typography>
            <Typography variant="caption">
              {t(locale, "detail.assignedAt")} {fmtTime(locale, ticket.assignedAt)}
            </Typography>
          </div>
        </div>
        {stateChip(ticket, locale)}
      </header>

      {/* Address hero: where the driver is actually going. */}
      <Card className={cn("gap-2 p-0", addrFrame(ticket))}>
        <div className="flex flex-col gap-2.5 p-4">
          <span
            className={cn(
              "flex items-center gap-1.5 font-bold",
              ready ? "text-success" : ticket.state === "Started" ? "text-info" : closed ? "text-muted-foreground" : "text-warning-foreground",
            )}
          >
            <MapPin className="size-4" aria-hidden />
            <Typography variant="caption" className="font-bold">
              {closed ? t(locale, "detail.address") : t(locale, "detail.addressDeliver")}
            </Typography>
          </span>
          <Typography variant="h1" className="font-extrabold" dir="auto">
            {ticket.order.addressLine || "—"}
          </Typography>
          {buildingBits.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {buildingBits.map((bit) => (
                <span
                  key={bit}
                  className="inline-flex items-center rounded-full border border-border bg-muted px-3 py-1 text-[0.8125rem] font-bold"
                >
                  {bit}
                </span>
              ))}
            </div>
          )}
          {ticket.order.addressNotes && (
            <div className="flex items-start gap-2 rounded-xl bg-info p-3 text-info-foreground">
              <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
              <Typography variant="body-sm" className="font-bold" dir="auto">
                {ticket.order.addressNotes}
              </Typography>
            </div>
          )}
        </div>
      </Card>

      {ticket.order.customerNote && (
        <div className="flex items-start gap-2 rounded-xl border border-warning bg-warning/15 p-3 text-warning-foreground">
          <Bell className="mt-0.5 size-4 shrink-0" aria-hidden />
          <div className="flex min-w-0 flex-col">
            <Typography variant="caption" className="font-bold">
              {t(locale, "detail.customerNote")}
            </Typography>
            <Typography variant="body-sm" dir="auto">
              {ticket.order.customerNote}
            </Typography>
          </div>
        </div>
      )}

      {!closed && (
        <div className="flex flex-col gap-3">
          {ticket.order.customerPhone ? (
            <a href={`tel:${ticket.order.customerPhone}`}>
              <Button size="action" variant="outline">
                <Phone className="size-5" />
                <Typography variant="label">
                  {t(locale, "detail.callCustomer")}
                  {phoneLast4 ? ` ·· ${phoneLast4}` : ""}
                </Typography>
              </Button>
            </a>
          ) : (
            <div className="flex flex-col gap-1">
              <Button size="action" variant="outline" disabled>
                <Phone className="size-5" />
                <Typography variant="label">{t(locale, "detail.callCustomer")}</Typography>
              </Button>
              <Typography variant="caption" className="text-center text-muted-foreground">
                {t(locale, "detail.noPhone")}
              </Typography>
            </div>
          )}
          {ticket.order.mapsUrl ? (
            <a href={ticket.order.mapsUrl} target="_blank" rel="noopener noreferrer">
              <Button size="action" variant="outline">
                <MapPin className="size-5" />
                <Typography variant="label">{t(locale, "detail.openInMaps")}</Typography>
              </Button>
            </a>
          ) : (
            <Button size="action" variant="outline" disabled>
              <MapPin className="size-5" />
              <Typography variant="label">{t(locale, "detail.openInMaps")}</Typography>
            </Button>
          )}
        </div>
      )}

      <dl className="flex flex-col divide-y divide-border rounded-xl border border-border bg-card px-4">
        <div className="flex items-center justify-between gap-3 py-3">
          <Typography variant="body-sm" className="text-muted-foreground">
            {t(locale, "detail.total")}
            {!closed && <span className="font-normal"> · {t(locale, "detail.cashSuffix")}</span>}
          </Typography>
          <Typography variant="body" className="font-bold" dir="ltr">
            {formatEgp(ticket.order.total, locale)}
          </Typography>
        </div>
        {branchName && (
          <div className="flex items-center justify-between gap-3 py-3">
            <Typography variant="body-sm" className="text-muted-foreground">
              {t(locale, "detail.branch")}
            </Typography>
            <Typography variant="body" className="font-bold">
              {branchName}
            </Typography>
          </div>
        )}
        {closed && (
          <>
            <div className="flex items-center justify-between gap-3 py-3">
              <Typography variant="body-sm" className="text-muted-foreground">
                {t(locale, "detail.assignedAt")}
              </Typography>
              <Typography variant="body" className="font-bold" dir="ltr">
                {fmtDateTime(locale, ticket.assignedAt)}
              </Typography>
            </div>
            <div className="flex items-center justify-between gap-3 py-3">
              <Typography variant="body-sm" className="text-muted-foreground">
                {t(locale, "detail.pickedUpAt")}
              </Typography>
              <Typography variant="body" className="font-bold" dir="ltr">
                {fmtDateTime(locale, ticket.startedAt)}
              </Typography>
            </div>
            <div className="flex items-center justify-between gap-3 py-3">
              <Typography variant="body-sm" className="text-muted-foreground">
                {t(locale, "detail.closedAt")}
              </Typography>
              <Typography variant="body" className="font-bold" dir="ltr">
                {fmtDateTime(locale, ticket.endedAt)}
              </Typography>
            </div>
          </>
        )}
      </dl>

      {/* Closed = a report, not a job: outcome, why, then the timeline above. */}
      {closed && (
        <div className="flex flex-col gap-3">
          <div
            className={cn(
              "flex items-center gap-3 rounded-xl p-4",
              failed ? "bg-destructive text-destructive-foreground" : "bg-success text-success-foreground",
            )}
          >
            {failed ? (
              <XCircle className="size-6 shrink-0" aria-hidden />
            ) : (
              <CheckCircle2 className="size-6 shrink-0" aria-hidden />
            )}
            <div className="flex min-w-0 flex-col">
              <Typography variant="h3" className="font-extrabold">
                {failed ? t(locale, "detail.failedLine") : t(locale, "detail.deliveredLine")}
              </Typography>
              <Typography variant="body-sm">
                {t(locale, "detail.closedAt")} {fmtDateTime(locale, ticket.endedAt)}
              </Typography>
            </div>
          </div>
          {failureText && (
            <div className="flex items-start gap-3 rounded-xl border border-border bg-card p-3.5">
              <Typography variant="body-sm" className="shrink-0 font-bold text-muted-foreground">
                {t(locale, "detail.whyLabel")}
              </Typography>
              <Typography variant="body-sm" className="font-bold" dir="auto">
                {failureText}
              </Typography>
            </div>
          )}
          {ticket.note && (
            <div className="flex items-start gap-3 rounded-xl border border-border bg-card p-3.5">
              <Typography variant="body-sm" className="shrink-0 font-bold text-muted-foreground">
                {t(locale, "detail.yourNoteLabel")}
              </Typography>
              <Typography variant="body-sm" className="font-bold" dir="auto">
                {ticket.note}
              </Typography>
            </div>
          )}
          <Typography variant="caption" className="text-center">
            {t(locale, "detail.noAction")}
          </Typography>
        </div>
      )}

      {/* State-based bar: Assigned → pickup only (enabled when the kitchen
          marked the order ready, disabled with a hint while preparing);
          Started → deliver + fail; Closed → report above, no actions. */}
      {ticket.state === "Started" ? (
        <div className="fixed inset-x-0 bottom-0 z-10 border-t border-border bg-card">
          <div className="mx-auto flex w-full max-w-xl flex-col gap-3 p-4 pb-[calc(1rem+4.5rem)]">
            <Link href={`/tasks/${ticket.id}/deliver`}>
              <Button size="action" variant="success">
                <Typography variant="label">
                  {t(locale, "detail.confirmDeliver")}
                </Typography>
              </Button>
            </Link>
            <Link href={`/tasks/${ticket.id}/fail`}>
              <Button size="action" variant="outline" className="border-destructive/60 text-destructive">
                <Typography variant="label">
                  {t(locale, "assignments.fail")}
                </Typography>
              </Button>
            </Link>
          </div>
        </div>
      ) : (
        !closed && (
          <div className="fixed inset-x-0 bottom-0 z-10 border-t border-border bg-card">
            <div className="mx-auto flex w-full max-w-xl flex-col gap-2 p-4 pb-[calc(1rem+4.5rem)]">
              {ready && (
                <Typography variant="caption" className="text-center font-bold text-success">
                  {t(locale, "detail.readyLine")}
                </Typography>
              )}
              <PickupButton
                assignmentId={ticket.id}
                locale={locale}
                ready={ready}
              />
            </div>
          </div>
        )
      )}

      {ticket.state === "Started" && <StopSharingButton locale={locale} />}
    </div>
  );
}
