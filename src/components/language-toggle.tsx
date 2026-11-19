"use client";

import { useRouter } from "next/navigation";
import { Languages } from "lucide-react";
import { Button } from "@/components/ui/button";
import { setLocale } from "@/lib/auth/actions";
import type { Locale } from "@/i18n";

// Client island: flips the locale cookie server-side, then refreshes.
// 48px icon target per the touch rules.
export function LanguageToggle({ locale }: { locale: Locale }) {
  const router = useRouter();
  const nextLocale: Locale = locale === "ar" ? "en" : "ar";

  async function handleToggle() {
    await setLocale(nextLocale);
    router.refresh();
  }

  return (
    <Button
      variant="ghost"
      size="icon"
      onClick={handleToggle}
      aria-label={locale === "ar" ? "Switch to English" : "التبديل إلى العربية"}
    >
      <Languages className="size-5" />
    </Button>
  );
}
