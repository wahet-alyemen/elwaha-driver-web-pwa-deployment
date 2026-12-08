import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, ArrowRight, Phone, MapPin } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Typography } from "@/components/ui/typography";
import { Button } from "@/components/ui/button";
import { AssignmentStateChip } from "@/components/status-chip";
import { ErrorAlert } from "@/components/error-alert";
import { PickupButton } from "@/components/pickup-button";
import { StopSharingButton } from "@/components/stop-sharing-button";
import { getLocale } from "@/lib/auth/actions";
import { getSessionUser } from "@/lib/auth/session";
import { listMine } from "@/lib/delivery/service";
import { formatEgp } from "@/lib/money";
import { ApiError } from "@/lib/api/errors";
import { t } from "@/i18n";

// RSC detail: ticket resolved from the D1 feed (no extra endpoint).
// Mutations are islands; reads stay server-rendered. The job action
// sits in a fixed bottom bar where the thumb already is.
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
  const chipState =
    ticket.state === "Started"
      ? ("started" as const)
      : ticket.state === "Closed"
        ? ("closed" as const)
        : ("assigned" as const);
  const branchName = rtl ? ticket.order.branchName_ar : ticket.order.branchName_en;
  const buildingBits = [ticket.order.buildingNo, ticket.order.floor, ticket.order.apartment].filter(
    Boolean,
  );
  const phoneLast4 = ticket.order.customerPhone?.replace(/\D/g, "").slice(-4);

  return (
    <div className="flex flex-col gap-4 pb-24">
      <header className="flex items-center justify-between gap-3">
        <Link
          href="/"
          aria-label={t(locale, "common.back")}
          className="flex size-(--touch-min) items-center justify-center rounded-lg"
        >
          <BackIcon className="size-5" />
        </Link>
        <Typography variant="h2">
          {t(locale, "detail.orderNumber")} #{ticket.order.orderNumber}
        </Typography>
        <AssignmentStateChip state={chipState} locale={locale} />
      </header>

      <Card>
        <CardContent className="flex flex-col gap-1 pt-4">
          <Typography variant="body-sm" className="text-muted-foreground">
            {t(locale, "detail.address")}
          </Typography>
          <Typography variant="h1" dir="auto">
            {ticket.order.addressLine || "—"}
          </Typography>
          {branchName && <Typography variant="body-sm">{branchName}</Typography>}
          {buildingBits.length > 0 && (
            <Typography variant="body" className="font-semibold" dir="auto">
              {buildingBits.join(" · ")}
            </Typography>
          )}
        </CardContent>
      </Card>

      {ticket.order.customerNote && (
        <div className="rounded-xl border border-border bg-muted px-4 py-3">
          <Typography variant="label">{t(locale, "detail.customerNote")}</Typography>
          <Typography variant="body" dir="auto" className="mt-1">
            {ticket.order.customerNote}
          </Typography>
        </div>
      )}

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

      <dl className="flex flex-col divide-y divide-border rounded-xl border border-border bg-card px-4">
        <div className="flex items-center justify-between gap-3 py-3">
          <Typography variant="body-sm" className="text-muted-foreground">
            {t(locale, "detail.total")}
          </Typography>
          <Typography variant="body" dir="ltr">
            {formatEgp(ticket.order.total, locale)}
          </Typography>
        </div>
        {branchName && (
          <div className="flex items-center justify-between gap-3 py-3">
            <Typography variant="body-sm" className="text-muted-foreground">
              {t(locale, "detail.branch")}
            </Typography>
            <Typography variant="body">{branchName}</Typography>
          </div>
        )}
      </dl>

      {/* State-based bar: Assigned → pickup only (enabled when the kitchen
          marked the order ready, disabled with a hint while preparing);
          Started → deliver + fail; Closed → caption. Each state shows
          exactly the actions it allows. */}
      {ticket.state === "Closed" ? (
        <Typography variant="caption" className="text-center">
          {t(locale, "status.closed")}
        </Typography>
      ) : (
        <div className="fixed inset-x-0 bottom-0 z-10 border-t border-border bg-card">
          <div className="mx-auto flex w-full max-w-xl flex-col gap-3 p-4 pb-[calc(1rem+4.5rem)]">
            {ticket.state === "Assigned" && (
              <>
                {ticket.order.status === "READY_FOR_PICKUP" && (
                  <Typography variant="caption" className="text-center font-semibold text-success">
                    {t(locale, "detail.readyForPickup")}
                  </Typography>
                )}
                <PickupButton
                  assignmentId={ticket.id}
                  locale={locale}
                  ready={ticket.order.status === "READY_FOR_PICKUP"}
                />
              </>
            )}
            {ticket.state === "Started" && (
              <>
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
              </>
            )}
          </div>
        </div>
      )}

      {ticket.state === "Started" && <StopSharingButton locale={locale} />}
    </div>
  );
}
