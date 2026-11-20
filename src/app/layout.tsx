import type { Metadata, Viewport } from "next";
import { cookies } from "next/headers";
import "./globals.css";
import { Toaster } from "@/components/ui/sonner";
import { TabBar } from "@/components/tab-bar";
import { OfflineBanner } from "@/components/offline-banner";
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
    <html lang={locale} dir={locale === "ar" ? "rtl" : "ltr"}>
      <body className="flex min-h-full flex-col antialiased">
        <OfflineBanner locale={locale} />
        <main className="mx-auto flex w-full max-w-xl flex-1 flex-col gap-4 p-4 pb-24">{children}</main>
        <TabBar locale={locale} />
        <Toaster position="top-center" />
      </body>
    </html>
  );
}
