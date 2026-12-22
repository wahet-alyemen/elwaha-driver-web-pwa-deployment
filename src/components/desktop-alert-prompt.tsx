"use client";

import { useState } from "react";
import { usePathname } from "next/navigation";
import { BellRing, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { Locale } from "@/i18n";
import { t } from "@/i18n";

const DISMISS_KEY = "waha-driver-desktop-dismissed";

type Permission = NotificationPermission | "unsupported";

function isIOS(): boolean {
  return (
    typeof navigator !== "undefined" &&
    /iPad|iPhone|iPod/.test(navigator.userAgent)
  );
}

function isInstalled(): boolean {
  return (
    typeof window !== "undefined" &&
    window.matchMedia("(display-mode: standalone)").matches
  );
}

// First-open permission prompt for OS-level alerts. Browsers need a user
// gesture to grant Notification.permission, so this banner is the entry
// point: Enable requests it from the tap (and covers the later push
// subscribe, which needs the same grant). Later persists the dismissal;
// /notifications keeps a manual subscribe button as the way back. Hidden
// on non-installed iOS — the install hint shows instead.
export function DesktopAlertPrompt({ locale }: { locale: Locale }) {
  const pathname = usePathname();
  const [permission, setPermission] = useState<Permission>(() =>
    typeof window !== "undefined" && "Notification" in window
      ? Notification.permission
      : "unsupported",
  );
  const [dismissed, setDismissed] = useState(() => {
    try {
      return (
        typeof window !== "undefined" &&
        window.localStorage.getItem(DISMISS_KEY) === "1"
      );
    } catch {
      return true;
    }
  });

  if (pathname === "/login") return null;
  if (dismissed) return null;
  if (permission !== "default" && permission !== "denied") return null;
  if (permission === "default" && isIOS() && !isInstalled()) return null;

  const dismiss = () => {
    setDismissed(true);
    try {
      window.localStorage.setItem(DISMISS_KEY, "1");
    } catch {
      // Storage unavailable — banner returns next visit.
    }
  };

  return (
    <div
      role="status"
      className="mx-auto flex w-full max-w-xl items-center gap-2 rounded-xl border border-border bg-card p-3 text-sm shadow-sm"
    >
      <BellRing className="size-4 shrink-0 text-muted-foreground" aria-hidden />
      {permission === "denied" ? (
        <span className="flex-1 text-muted-foreground">
          {t(locale, "notifications.denied")}
        </span>
      ) : (
        <button
          type="button"
          onClick={() => {
            void Notification.requestPermission().then((p) =>
              setPermission(p),
            );
          }}
          className="flex-1 cursor-pointer text-start font-medium text-primary hover:underline"
        >
          {t(locale, "notifications.enableBanner")}
        </button>
      )}
      <Button
        variant="ghost"
        size="sm"
        onClick={dismiss}
        aria-label={t(locale, "notifications.bannerLater")}
      >
        <X className="size-4" aria-hidden />
        {t(locale, "notifications.bannerLater")}
      </Button>
    </div>
  );
}
