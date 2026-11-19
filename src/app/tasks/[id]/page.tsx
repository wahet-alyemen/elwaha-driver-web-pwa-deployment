import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import Link from "next/link";
import { Phone, MapPin } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Typography } from "@/components/ui/typography";
import { Button } from "@/components/ui/button";
import { AssignmentStateChip } from "@/components/status-chip";
import { ErrorAlert } from "@/components/error-alert";
import { PickupButton } from "@/components/pickup-button";
import { DeliverForm } from "@/components/deliver-form";
import { FailForm } from "@/components/fail-form";
import { StopSharingButton } from "@/components/stop-sharing-button";
import { getLocale } from "@/lib/auth/actions";
import { getSessionUser } from "@/lib/auth/session";
import { listMine } from "@/lib/delivery/service";
import { ApiError } from "@/lib/api/errors";
import { t } from "@/i18n";

// RSC detail: ticket resolved from the D1 feed (no extra endpoint).
// Mutations are islands; reads stay server-rendered.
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
    if (e instanceof ApiError && e.statusCode === 401) redirect("/login");
    return <ErrorAlert error={t(locale, "errors.BACKEND_UNREACHABLE")} />;
  }

  const ticket = [...feed.open, ...feed.recent].find((x) => x.id === id);
  if (!ticket) notFound();

  const chipState =
    ticket.state === "Started"
      ? ("started" as const)
      : ticket.state === "Closed"
        ? ("closed" as const)
        : ("assigned" as const);
  const branchName =
    locale === "ar" ? ticket.order.branchName_ar : ticket.order.branchName_en;
  const addressParts = [
    ticket.order.addressLine,
    ticket.order.buildingNo,
    ticket.order.floor ? `floor ${ticket.order.floor}` : null,
    ticket.order.apartment ? `apt ${ticket.order.apartment}` : null,
  ].filter(Boolean);

  return (
    <div className="flex flex-col gap-4">
      <Link href="/" className="text-sm text-muted-foreground">
        ← {t(locale, "common.back")}
      </Link>

      <Card>
        <CardHeader>
          <div className="flex items-center justify-between gap-3">
            <CardTitle>
              {t(locale, "detail.orderNumber")} #{ticket.order.orderNumber}
            </CardTitle>
            <AssignmentStateChip state={chipState} locale={locale} />
          </div>
        </CardHeader>
        <CardContent className="flex flex-col gap-2">
          <Typography variant="body-sm" className="text-muted-foreground">
            {t(locale, "detail.address")}
          </Typography>
          <Typography variant="body">
            {addressParts.length > 0 ? addressParts.join("، ") : "—"}
          </Typography>
          {branchName && (
            <Typography variant="body-sm" className="text-muted-foreground">
              {t(locale, "detail.branch")}: {branchName}
            </Typography>
          )}
          <Typography variant="body-sm" className="text-muted-foreground">
            {t(locale, "detail.total")}: {ticket.order.total}
          </Typography>
          {ticket.order.customerPhone ? (
            <a href={`tel:${ticket.order.customerPhone}`} className="mt-1">
              <Button size="action" variant="outline">
                <Phone className="size-5" />
                <Typography variant="label">
                  {t(locale, "detail.callCustomer")}
                </Typography>
              </Button>
            </a>
          ) : (
            <Typography variant="caption">{t(locale, "detail.noPhone")}</Typography>
          )}
          {ticket.order.mapsUrl && (
            <a href={ticket.order.mapsUrl} target="_blank" rel="noopener noreferrer">
              <Button size="action">
                <MapPin className="size-5" />
                <Typography variant="label">
                  {t(locale, "detail.openInMaps")}
                </Typography>
              </Button>
            </a>
          )}
        </CardContent>
      </Card>

      {ticket.state === "Assigned" && (
        <PickupButton assignmentId={ticket.id} locale={locale} />
      )}
      {ticket.state === "Started" && (
        <>
          <DeliverForm assignmentId={ticket.id} locale={locale} />
          <FailForm assignmentId={ticket.id} locale={locale} />
          <StopSharingButton locale={locale} />
        </>
      )}
    </div>
  );
}
