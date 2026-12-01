"use client";

import Link from "next/link";
import { cn } from "@/lib/utils";
import { Typography } from "@/components/ui/typography";
import type { Locale } from "@/i18n";
import { t } from "@/i18n";
import { markNotificationReadAction } from "@/lib/notifications/actions";
import type { InboxItem } from "@/lib/notifications/actions";

// One inbox row. Tap marks it read (fire-and-forget) and deep-links to the
// task when the payload carries an assignmentId.
export function NotificationRow({
  item,
  locale,
}: {
  item: InboxItem;
  locale: Locale;
}) {
  const assignmentId =
    typeof item.data?.assignmentId === "string" ? item.data.assignmentId : null;
  const body = (
    <span className="flex flex-col gap-1">
      <span className="flex items-center gap-2">
        {!item.readAt && !item.resolvedAt && (
          <span
            aria-hidden
            className="size-2 shrink-0 rounded-full bg-primary"
          />
        )}
        <Typography
          variant="body"
          className={cn(!item.readAt && "font-semibold")}
        >
          {item.title}
        </Typography>
        {item.resolvedAt && (
          <Typography
            variant="body-sm"
            className="ms-auto shrink-0 text-muted-foreground"
          >
            {t(locale, "notifications.handled")}
          </Typography>
        )}
      </span>
      <Typography variant="body-sm" className="text-muted-foreground">
        {item.body}
      </Typography>
      <Typography variant="body-sm" className="text-muted-foreground">
        {new Date(item.createdAt).toLocaleString(
          locale === "ar" ? "ar-EG" : "en-US",
          { dateStyle: "medium", timeStyle: "short" },
        )}
      </Typography>
    </span>
  );
  const cls =
    "rounded-xl border border-border bg-card p-4 active:bg-accent";
  const onTap = () => {
    void markNotificationReadAction(item.id).catch(() => {});
  };
  if (assignmentId) {
    return (
      <Link href={`/tasks/${assignmentId}`} onClick={onTap} className={cls}>
        {body}
      </Link>
    );
  }
  return (
    <article className={cls} onClick={onTap}>
      {body}
    </article>
  );
}
