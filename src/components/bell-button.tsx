import Link from "next/link";
import { Bell } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { Locale } from "@/i18n";
import { t } from "@/i18n";

// Notification placeholder: icon → /notifications empty page. No badge
// count, no fetching — wired in the notifier phase.
export function BellButton({ locale }: { locale: Locale }) {
  return (
    <Link
      href="/notifications"
      aria-label={t(locale, "notifications.title")}
      className={cn(buttonVariants({ variant: "ghost", size: "icon" }))}
    >
      <Bell className="size-5" />
    </Link>
  );
}
