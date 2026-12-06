"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { setLocale } from "@/lib/auth/actions";
import type { Locale } from "@/i18n";
import { t } from "@/i18n";

const OPTIONS: { value: Locale; label: string }[] = [
  { value: "ar", label: "عربي" },
  { value: "en", label: "EN" },
];

// Segmented AR | EN control: both options always visible with the active
// one highlighted. Pending spinner + error toast so a slow or failed
// switch never looks dead (the old icon gave zero feedback).
export function LanguageToggle({ locale }: { locale: Locale }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [failed, setFailed] = useState(false);

  function select(next: Locale) {
    if (next === locale || pending) return;
    setFailed(false);
    startTransition(async () => {
      try {
        await setLocale(next);
        router.refresh();
      } catch {
        setFailed(true);
        toast.error(t(locale, "errors.UNKNOWN"));
      }
    });
  }

  return (
    <div
      role="group"
      aria-label={t(locale, "common.language")}
      className={cn(
        "flex min-h-(--touch-min) items-center gap-0.5 rounded-lg border bg-muted p-1",
        failed && "border-destructive",
      )}
    >
      {OPTIONS.map((opt) => {
        const active = opt.value === locale;
        return (
          <button
            key={opt.value}
            type="button"
            aria-pressed={active}
            disabled={pending}
            onClick={() => select(opt.value)}
            className={cn(
              "flex min-h-10 min-w-11 items-center justify-center gap-1 rounded-md px-2 text-sm font-semibold transition-all disabled:opacity-70",
              active
                ? "bg-card text-foreground shadow-sm ring-1 ring-border"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            {pending && !active ? (
              <Loader2 className="size-4 animate-spin" aria-hidden />
            ) : null}
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}
