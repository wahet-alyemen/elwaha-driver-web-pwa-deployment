import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { Typography } from "@/components/ui/typography";
import { FailForm } from "@/components/fail-form";
import { ErrorAlert } from "@/components/error-alert";
import { getLocale } from "@/lib/auth/actions";
import { getSessionUser } from "@/lib/auth/session";
import { listMine } from "@/lib/delivery/service";
import { ApiError } from "@/lib/api/errors";
import { t } from "@/i18n";

// Separate fail screen per prototype: reason radios + conditional note.
export default function FailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense>
      <FailContent params={params} />
    </Suspense>
  );
}

async function FailContent({ params }: { params: Promise<{ id: string }> }) {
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
  if (!ticket || ticket.state !== "Started") notFound();

  return (
    <div className="flex flex-col gap-4">
      <Typography variant="h2">{t(locale, "assignments.fail")}</Typography>
      <FailForm assignmentId={ticket.id} locale={locale} />
    </div>
  );
}
