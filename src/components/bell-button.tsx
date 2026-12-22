"use client";

import Link from "next/link";
import { useSyncExternalStore } from "react";
import { Bell } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { Locale } from "@/i18n";
import { t } from "@/i18n";
import {
  getPulseSnapshot,
  subscribePulse,
} from "@/lib/notifications/pulse-store";

// Notification bell: links to /notifications, badge shows the live unread
// count from the pulse store (written by <Notifier/>, the only poller).
export function BellButton({ locale }: { locale: Locale }) {
  const unread = useSyncExternalStore(
    subscribePulse,
    () => getPulseSnapshot().unread,
    () => 0,
  );
  return (
    <Link
      href="/notifications"
      aria-label={t(locale, "notifications.title")}
      className={cn(buttonVariants({ variant: "ghost", size: "icon" }), "relative")}
    >
      <Bell className="size-5" />
      {unread > 0 && (
        <span
          aria-hidden
          className="absolute -top-0.5 -end-0.5 flex min-h-5 min-w-5 items-center justify-center rounded-full bg-destructive px-1 text-[11px] font-bold text-destructive-foreground"
        >
          {unread > 99 ? "99+" : unread}
        </span>
      )}
    </Link>
  );
}
