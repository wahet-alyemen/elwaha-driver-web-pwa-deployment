import { Suspense } from "react";
import { redirect } from "next/navigation";
import { BellOff } from "lucide-react";
import { Typography } from "@/components/ui/typography";
import { SubscribeButton } from "@/components/subscribe-button";
import {
  MarkAllReadButton,
  MuteToggle,
} from "@/components/notification-controls";
import { NotificationRow } from "@/components/notification-row";
import { getLocale } from "@/lib/auth/actions";
import { getSessionUser } from "@/lib/auth/session";
import { getInboxAction } from "@/lib/notifications/actions";
import type { InboxItem } from "@/lib/notifications/actions";
import type { Locale } from "@/i18n";
import { t } from "@/i18n";

// Driver inbox: push-status card first (on / off / blocked is explicit),
// sound + mark-all controls, then the list grouped into unread ("New")
// and everything else ("Earlier"). Badge counts update via the pulse
// store (Notifier); this page revalidates on each visit.
export default function NotificationsPage() {
  return (
    <Suspense>
      <NotificationsContent />
    </Suspense>
  );
}

function Group({
  label,
  items,
  locale,
}: {
  label: string;
  items: InboxItem[];
  locale: Locale;
}) {
  return (
    <section className="flex flex-col gap-2.5">
      <Typography variant="body-sm" className="font-extrabold">
        {label}
      </Typography>
      <div className="flex flex-col gap-2.5">
        {items.map((item) => (
          <NotificationRow key={item.id} item={item} locale={locale} />
        ))}
      </div>
    </section>
  );
}

async function NotificationsContent() {
  const locale = await getLocale();
  const session = await getSessionUser().catch(() => null);
  if (!session) redirect("/login");

  const items = await getInboxAction().catch(() => []);
  const unread = items.filter((x) => !x.readAt && !x.resolvedAt);
  const earlier = items.filter((x) => x.readAt || x.resolvedAt);
  const unreadCount = unread.length;

  return (
    <div className="flex flex-col gap-4">
      <Typography variant="h2">{t(locale, "notifications.title")}</Typography>

      <SubscribeButton locale={locale} />

      {items.length > 0 && (
        <div className="flex items-center justify-between">
          <MuteToggle locale={locale} />
          <MarkAllReadButton locale={locale} />
        </div>
      )}

      {items.length === 0 ? (
        <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-border bg-card p-8 text-center">
          <BellOff className="size-8 text-muted-foreground" aria-hidden />
          <Typography variant="body-sm" className="text-muted-foreground">
            {t(locale, "notifications.empty")}
          </Typography>
          <MuteToggle locale={locale} />
        </div>
      ) : (
        <div className="flex flex-col gap-5">
          {unreadCount > 0 && (
            <Group label={`${t(locale, "notifications.groupNew")} · ${unreadCount}`} items={unread} locale={locale} />
          )}
          {earlier.length > 0 && (
            <Group label={t(locale, "notifications.groupEarlier")} items={earlier} locale={locale} />
          )}
        </div>
      )}
    </div>
  );
}
