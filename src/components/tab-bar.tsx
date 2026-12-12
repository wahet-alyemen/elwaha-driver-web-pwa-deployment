"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ClipboardList, Radar, History } from "lucide-react";
import { cn } from "@/lib/utils";
import { Typography } from "@/components/ui/typography";
import type { Locale } from "@/i18n";
import { t } from "@/i18n";

// Fixed bottom tab bar: thumb-reachable, 56px+ targets. Server pages stay
// RSC; only the active state is client.
const TABS = [
  { href: "/", key: "tasks", Icon: ClipboardList },
  { href: "/tracking", key: "tracking", Icon: Radar },
  { href: "/history", key: "history", Icon: History },
] as const;

export function TabBar({ locale }: { locale: Locale }) {
  const pathname = usePathname();
  if (pathname === "/login") return null;

  return (
    <nav
      aria-label={t(locale, "app.name")}
      className="fixed inset-x-0 bottom-0 z-10 border-t border-border bg-card"
    >
      <div className="mx-auto grid w-full max-w-xl grid-cols-3">
        {TABS.map(({ href, key, Icon }) => {
          const active =
            href === "/" ? pathname === "/" : pathname.startsWith(href);
          return (
            <Link
              key={href}
              href={href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "m-1.5 flex min-h-(--touch-min) flex-col items-center justify-center gap-0.5 rounded-xl",
                active ? "bg-muted text-foreground" : "text-muted-foreground",
              )}
            >
              <Icon className="size-5" aria-hidden />
              <Typography
                variant="caption"
                className={active ? "font-bold text-foreground" : undefined}
              >
                {t(locale, `tabs.${key}`)}
              </Typography>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
