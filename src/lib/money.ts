import type { Locale } from "@/i18n";

// Central money handler for the driver app (mirrors the customer app's
// utils/numbers.ts and the backend's MoneyService.toEgp convention).
//
// Backend delivery totals arrive in piastres (1 EGP = 100 piastres).
// Every driver surface must go through formatEgp — never render raw totals.

export const PIASTRES_PER_EGP = 100;

/** Piastres → whole EGP, floored (same boundary rule as the backend). */
export function toEgpFloor(piastres: number): number {
  return Math.floor(piastres / PIASTRES_PER_EGP);
}

/** Formatted EGP with locale digits + currency label. Null-safe. */
export function formatEgp(
  piastres: number | null | undefined,
  locale: Locale,
): string {
  if (piastres == null) return "—";
  const digits = new Intl.NumberFormat(
    locale === "ar" ? "ar-EG" : "en-US",
  ).format(toEgpFloor(piastres));
  const currency = locale === "ar" ? "ج.م" : "EGP";
  return `${digits} ${currency}`;
}
