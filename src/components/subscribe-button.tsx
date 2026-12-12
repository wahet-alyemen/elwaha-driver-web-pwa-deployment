"use client";

import { useCallback, useEffect, useState } from "react";
import { BellRing, BellOff, CheckCircle2, Loader2, Smartphone } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Typography } from "@/components/ui/typography";
import { cn } from "@/lib/utils";
import type { Locale } from "@/i18n";
import { t } from "@/i18n";
import {
  getVapidKeyAction,
  subscribePushAction,
} from "@/lib/notifications/actions";

type Status =
  | "checking"
  | "unsupported"
  | "install-first"
  | "denied"
  | "subscribed"
  | "unsubscribed"
  | "busy"
  | "error";

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) outputArray[i] = rawData.charCodeAt(i);
  return outputArray;
}

function isIOS(): boolean {
  return (
    typeof navigator !== "undefined" &&
    /iPad|iPhone|iPod/.test(navigator.userAgent)
  );
}

function isInstalled(): boolean {
  return (
    typeof window !== "undefined" &&
    window.matchMedia("(display-mode: standalone)").matches
  );
}

// Push opt-in. The tap counts as the user gesture iOS requires: permission
// request → VAPID key (server action, cookie auth) → pushManager.subscribe →
// post endpoint+keys+locale (server action attaches locale from the cookie).
// Hidden on non-installed iOS — the install hint shows instead.
export function SubscribeButton({ locale }: { locale: Locale }) {
  const [status, setStatus] = useState<Status>("checking");

  useEffect(() => {
    if (
      !("serviceWorker" in navigator) ||
      !("PushManager" in window) ||
      !("Notification" in window)
    ) {
      setStatus("unsupported");
      return;
    }
    if (isIOS() && !isInstalled()) {
      setStatus("install-first");
      return;
    }
    if (Notification.permission === "denied") {
      setStatus("denied");
      return;
    }
    let cancelled = false;
    navigator.serviceWorker.ready
      .then((reg) => reg.pushManager.getSubscription())
      .then((sub) => {
        if (!cancelled) setStatus(sub ? "subscribed" : "unsubscribed");
      })
      .catch(() => {
        if (!cancelled) setStatus("unsubscribed");
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const subscribe = useCallback(async () => {
    setStatus("busy");
    try {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setStatus("denied");
        return;
      }
      const keyRes = await getVapidKeyAction();
      if (!keyRes.ok || !keyRes.publicKey) {
        setStatus("error");
        return;
      }
      const reg = await navigator.serviceWorker.ready;
      // Fresh copy: PushManager types demand a view over a real ArrayBuffer.
      const raw = urlBase64ToUint8Array(keyRes.publicKey);
      const applicationServerKey = new Uint8Array(raw.length);
      applicationServerKey.set(raw);
      const sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey,
      });
      const json = sub.toJSON();
      if (!json.endpoint || !json.keys?.p256dh || !json.keys?.auth) {
        setStatus("error");
        return;
      }
      const res = await subscribePushAction({
        endpoint: json.endpoint,
        p256dh: json.keys.p256dh,
        auth: json.keys.auth,
      });
      setStatus(res.ok ? "subscribed" : "error");
    } catch {
      setStatus("error");
    }
  }, []);

  if (status === "checking") return null;
  // Push-status card: the opt-in state is a first-class citizen, not a
  // bare button. Icon tile carries the state (icon+color), the body says
  // what the driver gains, and the CTA lives inside the card.
  const card = (tone: "ok" | "info" | "bad" | "lost", icon: React.ReactNode, title: string, body?: string, action?: React.ReactNode) => (
    <section
      className={cn(
        "flex items-center gap-3 rounded-xl border-2 p-3.5",
        tone === "ok" && "border-success bg-success/10",
        tone === "info" && "border-info bg-info/10",
        tone === "bad" && "border-destructive bg-destructive/10",
        tone === "lost" && "border-border bg-card",
      )}
    >
      <span
        className={cn(
          "flex size-10.5 shrink-0 items-center justify-center rounded-xl",
          tone === "ok" && "bg-success text-success-foreground",
          tone === "info" && "bg-info text-info-foreground",
          tone === "bad" && "bg-destructive text-destructive-foreground",
          tone === "lost" && "bg-muted text-muted-foreground",
        )}
      >
        {icon}
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <Typography variant="body-sm" className={cn("font-bold", tone === "ok" && "text-success")}>
          {title}
        </Typography>
        {body && (
          <Typography variant="caption" className="text-muted-foreground" dir="auto">
            {body}
          </Typography>
        )}
      </div>
      {action}
    </section>
  );
  if (status === "install-first") {
    return card("lost", <Smartphone className="size-5" aria-hidden />, t(locale, "notifications.installFirst"));
  }
  if (status === "unsupported") {
    return card("lost", <BellOff className="size-5" aria-hidden />, t(locale, "notifications.unsupported"));
  }
  if (status === "denied") {
    return card("bad", <BellOff className="size-5" aria-hidden />, t(locale, "notifications.pushBlockedTitle"), t(locale, "notifications.denied"));
  }
  if (status === "error") {
    return card("bad", <BellOff className="size-5" aria-hidden />, t(locale, "notifications.subscribeFailed"));
  }
  if (status === "subscribed") {
    return card("ok", <CheckCircle2 className="size-5" aria-hidden />, t(locale, "notifications.subscribed"), t(locale, "notifications.pushBody"));
  }
  return card(
    "info",
    <BellRing className="size-5" aria-hidden />,
    t(locale, "notifications.pushOffTitle"),
    t(locale, "notifications.pushBody"),
    <Button
      size="sm"
      onClick={() => void subscribe()}
      disabled={status === "busy"}
      className="shrink-0"
    >
      {status === "busy" && <Loader2 className="size-4 animate-spin" aria-hidden />}
      {t(locale, "notifications.subscribe")}
    </Button>,
  );
}
