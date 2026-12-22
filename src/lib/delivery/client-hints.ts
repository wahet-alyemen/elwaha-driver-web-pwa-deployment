/**
 * Client hints sent with the D6 connect call (Flow B Phase 2). The server
 * resolves the tracking provider from pin > hint > env — the PWA only
 * reports device facts, it never picks a provider by name.
 */
export interface ClientHints {
  platform: "android" | "ios" | "other";
  native: boolean;
  /** Selected provider id (picker, non-native only). Omitted in wrappers. */
  provider?: string;
}

export function getClientHints(): ClientHints {
  const ua = navigator.userAgent;
  const platform: ClientHints["platform"] = /Android/i.test(ua)
    ? "android"
    : /iPhone|iPad|iPod/i.test(ua)
      ? "ios"
      : "other";
  const capacitor = (
    window as unknown as { Capacitor?: { isNative?: boolean } }
  ).Capacitor;
  return { platform, native: capacitor?.isNative === true };
}
