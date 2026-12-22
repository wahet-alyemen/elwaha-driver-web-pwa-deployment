import { Suspense } from "react";
import { redirect } from "next/navigation";
import { Typography } from "@/components/ui/typography";
import { ErrorAlert } from "@/components/error-alert";
import { BellButton } from "@/components/bell-button";
import { LanguageToggle } from "@/components/language-toggle";
import { RefreshButton } from "@/components/refresh-button";
import { TrackingPoller } from "@/components/tracking-poller";
import { getLocale } from "@/lib/auth/actions";
import { getSessionUser } from "@/lib/auth/session";
import { getSetup, listMine } from "@/lib/delivery/service";
import { ApiError } from "@/lib/api/errors";
import { t } from "@/i18n";

// OwnTracks connect (Chunk 3): D6 link → D7 poll → bottom-bar morph.
// Guide lives in <details>, open while setting up ( native, no JS ).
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

  let feed;
  try {
    feed = await listMine();
  } catch (e) {
    if (e instanceof ApiError && e.statusCode === 401) redirect("/login?reason=expired");
    return <ErrorAlert error={t(locale, "errors.BACKEND_UNREACHABLE")} variant="warning" />;
  }

  // Decision 1: the connect entry only exists while a Started ticket is open.
  // No-hidden-buttons rule: with an Assigned ticket but no Started one,
  // render Connect disabled + connect.noWindow hint instead of hiding it.
  const hasStartedTicket = feed.open.some((x) => x.state === "Started");
  const hasOpenTicket = feed.open.length > 0;

  // Provider guide payload (Flow B Phase 2): steps + store links resolved
  // server-side by env default — no token issued, no version bumped. Null
  // on backend outage: poller hides store links, static guide steps remain.
  const setup = await getSetup().catch(() => null);
  const guideSteps =
    setup && setup.steps.length > 0
      ? setup.steps.map((key) => t(locale, key))
      : [
          t(locale, "connect.guideStep1"),
          t(locale, "connect.guideStep2"),
          t(locale, "connect.guideStep3"),
          t(locale, "connect.guideStep4"),
          t(locale, "connect.guideStep5"),
        ];

  return (
    <div className="flex flex-col gap-4">
      <header className="flex items-center justify-between gap-3">
        <Typography variant="h2" className="text-[28px] leading-[1.15] font-extrabold">
          {t(locale, "connect.title")}
        </Typography>
        <div className="flex items-center gap-1">
          <RefreshButton locale={locale} />
          <BellButton locale={locale} />
          <LanguageToggle locale={locale} />
        </div>
      </header>

      <TrackingPoller
        locale={locale}
        hasStartedTicket={hasStartedTicket}
        hasOpenTicket={hasOpenTicket}
        setup={setup}
      />

      <details className="rounded-xl border border-border bg-card p-4" open={!hasStartedTicket}>
        <summary className="cursor-pointer">
          <Typography variant="label">{t(locale, "connect.guideTitle")}</Typography>
        </summary>
        <ol className="mt-3 flex flex-col gap-2">
          {guideSteps.map((step, i) => (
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
