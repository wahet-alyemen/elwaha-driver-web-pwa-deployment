import { Suspense } from "react";
import { redirect } from "next/navigation";
import { AssignmentCard } from "@/components/assignment-card";
import { LanguageToggle } from "@/components/language-toggle";
import { Typography } from "@/components/ui/typography";
import { ErrorAlert } from "@/components/error-alert";
import { getLocale } from "@/lib/auth/actions";
import { getSessionUser } from "@/lib/auth/session";
import { listMine } from "@/lib/delivery/service";
import { ApiError } from "@/lib/api/errors";
import type { DriverTicket } from "@/lib/delivery/types";
import { logout } from "@/lib/auth/actions";
import { Button } from "@/components/ui/button";
import { t } from "@/i18n";

function chipState(state: DriverTicket["state"]): "assigned" | "started" | "closed" {
  return state === "Started" ? "started" : state === "Closed" ? "closed" : "assigned";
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
    if (e instanceof ApiError && e.statusCode === 401) redirect("/login");
    return (
      <div className="flex flex-col gap-4">
        <ErrorAlert error={t(locale, "errors.BACKEND_UNREACHABLE")} />
      </div>
    );
  }

  const name =
    [session.firstName, session.lastName].filter(Boolean).join(" ") || t(locale, "app.name");

  return (
    <div className="flex flex-col gap-4">
      <header className="flex items-center justify-between gap-3">
        <div>
          <Typography variant="h2">{t(locale, "assignments.title")}</Typography>
          <Typography variant="caption">{name}</Typography>
        </div>
        <div className="flex items-center gap-2">
          <LanguageToggle locale={locale} />
          <form action={logout}>
            <Button variant="ghost" size="sm" type="submit">
              {t(locale, "auth.logout")}
            </Button>
          </form>
        </div>
      </header>

      {feed.open.length === 0 && feed.recent.length === 0 ? (
        <Typography variant="body" className="text-muted-foreground">
          {t(locale, "assignments.empty")}
        </Typography>
      ) : (
        <>
          <div className="flex flex-col gap-3">
            {feed.open.map((ticket) => (
              <AssignmentCard
                key={ticket.id}
                href={`/tasks/${ticket.id}`}
                locale={locale}
                assignment={{
                  id: ticket.id,
                  state: chipState(ticket.state),
                  orderNumber: ticket.order.orderNumber,
                  addressLine: ticket.order.addressLine ?? "",
                  zoneName:
                    locale === "ar"
                      ? ticket.order.branchName_ar
                      : ticket.order.branchName_en,
                }}
              />
            ))}
          </div>
          {feed.recent.length > 0 && (
            <div className="flex flex-col gap-3">
              <Typography variant="h3">
                {t(locale, "status.closed")}
              </Typography>
              {feed.recent.map((ticket) => (
                <AssignmentCard
                  key={ticket.id}
                  href={`/tasks/${ticket.id}`}
                  locale={locale}
                  assignment={{
                    id: ticket.id,
                    state: chipState(ticket.state),
                    orderNumber: ticket.order.orderNumber,
                    addressLine: ticket.order.addressLine ?? "",
                    zoneName:
                      locale === "ar"
                        ? ticket.order.branchName_ar
                        : ticket.order.branchName_en,
                  }}
                />
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
