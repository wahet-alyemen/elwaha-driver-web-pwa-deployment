import ar from "./ar.json";
import en from "./en.json";

export type Locale = "ar" | "en";
export const DEFAULT_LOCALE: Locale = "ar";
export const LOCALES: Locale[] = ["ar", "en"];

type Dict = typeof en;

const dicts: Record<Locale, Dict> = { ar: ar as Dict, en };

function getPath(dict: Dict, path: string): string | undefined {
  return path
    .split(".")
    .reduce<unknown>((acc, key) => {
      if (acc && typeof acc === "object" && key in acc) {
        return (acc as Record<string, unknown>)[key];
      }
      return undefined;
    }, dict) as string | undefined;
}

// Typed dot-path lookup. Falls back to English, then to the key itself.
export function t(locale: Locale, path: string): string {
  return getPath(dicts[locale], path) ?? getPath(dicts.en, path) ?? path;
}

// Backend §7 error codes → translation keys. Unknown codes → UNKNOWN.
const ERROR_CODES = new Set([
  "ASSIGNMENT_NOT_FOUND",
  "ASSIGNMENT_NOT_STARTED",
  "ASSIGNMENT_ALREADY_STARTED",
  "ASSIGNMENT_CLOSED",
  "ORDER_NOT_ASSIGNABLE",
  "NO_ACTIVE_WINDOW",
  "PROVIDER_NOT_ALLOWED",
  "FAILURE_REASON_INVALID",
  "FAILURE_NOTE_REQUIRED",
  "FORBIDDEN",
  "LOGIN_FAILED",
  "BACKEND_UNREACHABLE",
  "UNAUTHORIZED",
  "INVALID_PHONE",
]);

export function tErrorCode(locale: Locale, code: string | undefined): string {
  if (code && ERROR_CODES.has(code)) return t(locale, `errors.${code}`);
  return t(locale, "errors.UNKNOWN");
}
