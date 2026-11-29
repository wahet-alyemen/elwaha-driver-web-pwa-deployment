import type { Metadata, Viewport } from "next";
import { cookies } from "next/headers";
import "./globals.css";
import { Toaster } from "@/components/ui/sonner";
import { TabBar } from "@/components/tab-bar";
import { OfflineBanner } from "@/components/offline-banner";
import { SessionKeeper } from "@/components/session-keeper";
import { ServiceWorkerRegister } from "@/components/service-worker-register";
import { Notifier } from "@/components/notifier";
import { DesktopAlertPrompt } from "@/components/desktop-alert-prompt";
import { LOCALE_COOKIE } from "@/lib/auth/cookies";
import { DEFAULT_LOCALE, type Locale } from "@/i18n";

export const metadata: Metadata = {
  title: "Waha Driver",
  description: "Waha delivery driver tasks — مهام توصيل واحة",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "Waha Driver",
  },
  icons: {
    apple: "/icons/apple-touch-180.png",
  },
  // Opt out of automatic browser translation prompts: the app ships full
  // ar/en natively via the in-app toggle, machine translation would break
  // operational wording.
  other: {
    google: "notranslate",
  },
};

export const viewport: Viewport = {
  themeColor: "#ffffff",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

// Locale comes from a cookie: request-time data, so block prerender.
export const instant = false;

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const cookieLocale = (await cookies()).get(LOCALE_COOKIE)?.value;
  const locale: Locale = cookieLocale === "en" || cookieLocale === "ar" ? cookieLocale : DEFAULT_LOCALE;

  return (
    <html
      lang={locale}
      dir={locale === "ar" ? "rtl" : "ltr"}
      translate="no"
      className="notranslate"
    >
      <body className="flex min-h-full flex-col antialiased">
        <OfflineBanner locale={locale} />
        <SessionKeeper />
        <ServiceWorkerRegister />
        <Notifier locale={locale} />
        <main className="mx-auto flex w-full max-w-xl flex-1 flex-col gap-4 p-4 pb-24"><DesktopAlertPrompt locale={locale} />{children}</main>
        <TabBar locale={locale} />
        <Toaster position="top-center" />
      </body>
    </html>
  );
}
