// Egyptian phone validation + E.164 normalization.
// Copied from waha-customer src/lib/utils/phone.ts (driver-local copy:
// separate repo, separate deploy).
const LOCAL_REGEX = /^01\d{9}$/;
const E164_REGEX = /^\+201\d{9}$/;

export interface PhoneValidationResult {
  valid: boolean;
  error?: string;
  normalized?: string;
}

export function validateEgyptianPhone(phone: string): PhoneValidationResult {
  const trimmed = phone.trim();
  if (!trimmed) return { valid: false, error: "Phone number is required" };
  if (LOCAL_REGEX.test(trimmed)) return { valid: true, normalized: trimmed };
  if (E164_REGEX.test(trimmed)) return { valid: true, normalized: trimmed };
  return {
    valid: false,
    error: "Phone must be 11 digits starting with 01 (e.g., 01234567890) or +201xxxxxxxxx",
  };
}

export function normalizeToE164(phone: string): string {
  const validation = validateEgyptianPhone(phone);
  if (!validation.valid) throw new Error(validation.error || "Invalid phone number");
  const trimmed = phone.trim();
  if (trimmed.startsWith("+201")) return trimmed;
  return `+20${trimmed.slice(1)}`;
}
