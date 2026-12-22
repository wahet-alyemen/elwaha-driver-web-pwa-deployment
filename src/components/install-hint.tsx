"use client";

import { useState } from "react";
import { X } from "lucide-react";
import { Typography } from "@/components/ui/typography";
import type { Locale } from "@/i18n";
import { t } from "@/i18n";

const DISMISS_COOKIE = "waha-driver-install";

// Inline install hint (Chunk 4): no separate screen, no beforeinstallprompt
// games. Hidden when already installed (standalone) or dismissed (cookie).
// iOS gets inline numbered steps; Android a single line.
export function InstallHint({
  locale,
  initiallyDismissed,
}: {
  locale: Locale;
  initiallyDismissed: boolean;
}) {
  const [visible, setVisible] = useState(!initiallyDismissed);
  // Lazy initializers: no setState-in-effect, SSR-safe via typeof guards.
  const [standalone] = useState(
    () => typeof window !== "undefined" && window.matchMedia("(display-mode: standalone)").matches,
  );
  const [isIOS] = useState(
    () => typeof navigator !== "undefined" && /iPad|iPhone|iPod/.test(navigator.userAgent),
  );

  if (!visible || standalone) return null;

  function dismiss() {
    document.cookie = `${DISMISS_COOKIE}=dismissed; path=/; max-age=${60 * 60 * 24 * 365}`;
    setVisible(false);
  }

  return (
    <div className="flex flex-col gap-2 rounded-xl border border-dashed border-border px-4 py-3">
      <div className="flex items-center justify-between gap-3">
        <Typography variant="body-sm" className="text-muted-foreground">
          {isIOS ? t(locale, "install.howTitle") : t(locale, "assignments.installHint")}
        </Typography>
        <button
          type="button"
          onClick={dismiss}
          aria-label={t(locale, "install.dismiss")}
          className="flex size-(--touch-min) shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:text-foreground"
        >
          <X className="size-5" />
        </button>
      </div>
      {isIOS ? (
        <ol className="flex flex-col gap-1">
          {[t(locale, "install.iosStep1"), t(locale, "install.iosStep2"), t(locale, "install.iosStep3")].map(
            (step, i) => (
              <li key={i} className="flex items-start gap-2">
                <span
                  aria-hidden
                  className="flex size-5 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-bold"
                >
                  {i + 1}
                </span>
                <Typography variant="body-sm">{step}</Typography>
              </li>
            ),
          )}
        </ol>
      ) : (
        <Typography variant="caption">{t(locale, "install.androidStep")}</Typography>
      )}
    </div>
  );
}
