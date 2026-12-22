import { Suspense } from "react";
import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import Link from "next/link";
import { AssignmentCard } from "@/components/assignment-card";
import { InstallHint } from "@/components/install-hint";
import { LanguageToggle } from "@/components/language-toggle";
import { BellButton } from "@/components/bell-button";
import { RefreshButton } from "@/components/refresh-button";
import { Typography } from "@/components/ui/typography";
import { ErrorAlert } from "@/components/error-alert";
import { TrackStateChip } from "@/components/status-chip";
import { getLocale } from "@/lib/auth/actions";
import { getSessionUser } from "@/lib/auth/session";
import { listMine } from "@/lib/delivery/service";
import { ApiError } from "@/lib/api/errors";
import type { DriverTicket } from "@/lib/delivery/types";
import { logout } from "@/lib/auth/actions";
import { getTrackState } from "@/lib/delivery/actions";
import { resolveRowState } from "@/lib/delivery/tracking-row";
import { Button } from "@/components/ui/button";
import { t } from "@/i18n";

function chipState(state: DriverTicket["state"]): "assigned" | "started" | "closed" {
  return state === "Started" ? "started" : state === "Closed" ? "closed" : "assigned";
}

function branchName(ticket: DriverTicket, locale: "ar" | "en") {
  return locale === "ar" ? ticket.order.branchName_ar : ticket.order.branchName_en;
}

// RSC: session gate + D1 feed. Phone receives rendered HTML only.
export default function HomePage() {
  return (
    <Suspense>
      <HomeContent />
    </Suspense>
  );
}

async function HomeContent() {
  const locale = await getLocale();
  const session = await getSessionUser().catch(() => null);
  if (!session) redirect("/login");

  let feed;
  try {
    feed = await listMine();
  } catch (e) {
    if (e instanceof ApiError && e.statusCode === 401) redirect("/login?reason=expired");
    return (
      <div className="flex flex-col gap-4">
        <ErrorAlert error={t(locale, "errors.BACKEND_UNREACHABLE")} variant="warning" />
      </div>
    );
  }

  const name =
    [session.firstName, session.lastName].filter(Boolean).join(" ") || t(locale, "app.name");
  // On-trip first, then ready-for-pickup, then still-preparing — the job
  // that needs the thumb is on top.
  const isReady = (ticket: DriverTicket) =>
    ticket.state === "Assigned" && ticket.order.status === "READY_FOR_PICKUP";
  const open = [...feed.open].sort((a, b) =>
    a.state === b.state
      ? Number(isReady(b)) - Number(isReady(a))
      : a.state === "Started"
        ? -1
        : 1,
  );

  // Decision 4: cheap last-known state from the poller cookie —
  // no extra request per home visit. Fresh (< 3 min) live verdict → LIVE,
  // open Started ticket without one → STALE, otherwise LOST.
  const track = await getTrackState().catch(() => null);
  const rowState = resolveRowState(track, open.some((t) => t.state === "Started"));
  const installDismissed =
    (await cookies()).get("waha-driver-install")?.value === "dismissed";

  return (
    <div className="flex flex-col gap-4">
      <header className="flex items-center justify-between gap-3">
        <div>
          <Typography variant="h2">{t(locale, "assignments.title")}</Typography>
          <Typography variant="caption">
          {t(locale, "assignments.hello")} {name}
        </Typography>
        </div>
        <div className="flex items-center gap-1">
          <RefreshButton locale={locale} />
          <BellButton locale={locale} />
          <LanguageToggle locale={locale} />
          <form action={logout}>
            <Button variant="ghost" size="sm" type="submit">
              {t(locale, "auth.logout")}
            </Button>
          </form>
        </div>
      </header>

      {/* Tracking row → Chunk-3 connect screen. LOST until first ping. */}
      <Link
        href="/tracking"
        className="flex min-h-(--touch-action) items-center justify-between gap-3 rounded-xl border border-border bg-card px-4"
      >
        <Typography variant="label">{t(locale, "assignments.trackingRow")}</Typography>
        <TrackStateChip state={rowState} locale={locale} />
      </Link>

      {open.length === 0 ? (
        <Typography variant="body" className="text-muted-foreground">
          {t(locale, "assignments.empty")}
        </Typography>
      ) : (
        <div className="flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <Typography variant="label" className="text-foreground">
              {t(locale, "assignments.awaiting")}
            </Typography>
            <Typography variant="caption">
              {t(locale, "assignments.sortHint")}
            </Typography>
          </div>
          {open.map((ticket) => (
            <AssignmentCard
              key={ticket.id}
              href={`/tasks/${ticket.id}`}
              locale={locale}
              assignment={{
                id: ticket.id,
                state: chipState(ticket.state),
                orderNumber: ticket.order.orderNumber,
                addressLine: ticket.order.addressLine ?? "",
                zoneName: branchName(ticket, locale),
                orderStatus:
                  ticket.state === "Assigned" ? ticket.order.status : null,
              }}
            />
          ))}
        </div>
      )}

      <InstallHint locale={locale} initiallyDismissed={installDismissed} />
    </div>
  );
}
