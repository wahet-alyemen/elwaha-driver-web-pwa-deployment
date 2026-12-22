"use client";

import Link from "next/link";
import { BellRing, Package } from "lucide-react";
import { cn } from "@/lib/utils";
import { Typography } from "@/components/ui/typography";
import type { Locale } from "@/i18n";
import { t } from "@/i18n";
import { markNotificationReadAction } from "@/lib/notifications/actions";
import type { InboxItem } from "@/lib/notifications/actions";

// One inbox row. Tap marks it read (fire-and-forget) and deep-links to the
// task when the payload carries an assignmentId.
//
// The icon tile carries kind+urgency (icon+color, never color alone):
// amber bell = actionable reminder, blue box = a task update. Unread rows
// get the info tint, bold title and the dot.
export function NotificationRow({
  item,
  locale,
}: {
  item: InboxItem;
  locale: Locale;
}) {
  const assignmentId =
    typeof item.data?.assignmentId === "string" ? item.data.assignmentId : null;
  const unread = !item.readAt && !item.resolvedAt;
  const actionable = item.urgency === "ACTIONABLE";
  const Icon = actionable ? BellRing : Package;
  const body = (
    <span className="flex flex-col gap-1">
      <Typography
        variant="body-sm"
        className={cn(unread && "font-bold")}
      >
        {item.title}
      </Typography>
      <Typography variant="caption" className="text-muted-foreground">
        {item.body}
      </Typography>
      <Typography variant="caption" className="text-muted-foreground">
        {new Date(item.createdAt).toLocaleString(
          locale === "ar" ? "ar-EG" : "en-US",
          { dateStyle: "medium", timeStyle: "short" },
        )}
      </Typography>
      {item.resolvedAt && (
        <Typography variant="caption" className="font-bold text-muted-foreground">
          {t(locale, "notifications.handled")}
        </Typography>
      )}
    </span>
  );
  const cls = cn(
    "flex items-start gap-3 rounded-xl border p-3.5 active:bg-accent",
    unread
      ? "border-info/40 bg-info/5"
      : "border-border bg-card",
  );
  const onTap = () => {
    void markNotificationReadAction(item.id).catch(() => {});
  };
  const tile = (
    <span
      className={cn(
        "flex size-10 shrink-0 items-center justify-center rounded-xl border",
        actionable
          ? "border-warning bg-warning/20 text-warning-foreground"
          : "border-border bg-muted text-info",
      )}
    >
      <Icon className="size-4.5" aria-hidden />
    </span>
  );
  const dot = unread ? (
    <span aria-hidden className="mt-1.5 size-2 shrink-0 rounded-full bg-info" />
  ) : null;
  if (assignmentId) {
    return (
      <Link href={`/tasks/${assignmentId}`} onClick={onTap} className={cls}>
        {tile}
        <span className="flex min-w-0 flex-1 flex-col">{body}</span>
        {dot}
      </Link>
    );
  }
  return (
    <article onClick={onTap} className={cls}>
      {tile}
      <span className="flex min-w-0 flex-1 flex-col">{body}</span>
      {dot}
    </article>
  );
}
