import type { Locale } from "@/i18n";

// Compact date/time helpers for driver-facing screens. ar-EG renders
// Arabic-Indic digits; en-GB keeps 24h-ish short form. Never throw on
// odd server input: an em dash placeholder beats a crashed RSC.
export function fmtDateTime(locale: Locale, iso: string | null | undefined): string {
  if (!iso) return "—";
  try {
    return new Date(iso).toLocaleString(locale === "ar" ? "ar-EG" : "en-GB", {
      hour: "2-digit",
      minute: "2-digit",
      day: "2-digit",
      month: "2-digit",
    });
  } catch {
    return "—";
  }
}

export function fmtTime(locale: Locale, iso: string | null | undefined): string {
  if (!iso) return "—";
  try {
    return new Date(iso).toLocaleTimeString(locale === "ar" ? "ar-EG" : "en-GB", {
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return "—";
  }
}
