import { Suspense } from "react";
import { redirect } from "next/navigation";
import { BellOff } from "lucide-react";
import { Typography } from "@/components/ui/typography";
import { getLocale } from "@/lib/auth/actions";
import { getSessionUser } from "@/lib/auth/session";
import { t } from "@/i18n";

// Notification placeholder: empty state only. Badge counts and push
// wiring land in the notifier phase.
export default function NotificationsPage() {
  return (
    <Suspense>
      <NotificationsContent />
    </Suspense>
  );
}

async function NotificationsContent() {
  const locale = await getLocale();
  const session = await getSessionUser().catch(() => null);
  if (!session) redirect("/login");

  return (
    <div className="flex flex-col gap-4">
      <Typography variant="h2">{t(locale, "notifications.title")}</Typography>
      <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-border bg-card p-8 text-center">
        <BellOff className="size-8 text-muted-foreground" aria-hidden />
        <Typography variant="body-sm" className="text-muted-foreground">
          {t(locale, "notifications.empty")}
        </Typography>
      </div>
    </div>
  );
}
