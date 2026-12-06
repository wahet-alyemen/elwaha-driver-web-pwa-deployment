"use client";

import { useCallback, useEffect, useState } from "react";
import { BellRing, BellOff, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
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
  if (status === "install-first") {
    return (
      <p className="text-center text-sm text-muted-foreground">
        {t(locale, "notifications.installFirst")}
      </p>
    );
  }
  if (status === "unsupported" || status === "denied") {
    return (
      <div className="flex items-center justify-center gap-2 text-sm text-muted-foreground">
        <BellOff className="size-4" aria-hidden />
        <span>
          {t(
            locale,
            status === "denied"
              ? "notifications.denied"
              : "notifications.unsupported",
          )}
        </span>
      </div>
    );
  }
  if (status === "subscribed") {
    return (
      <div className="flex items-center justify-center gap-2 text-sm text-muted-foreground">
        <BellRing className="size-4" aria-hidden />
        <span>{t(locale, "notifications.subscribed")}</span>
      </div>
    );
  }
  return (
    <Button
      onClick={() => void subscribe()}
      disabled={status === "busy"}
      className="w-full"
    >
      {status === "busy" && <Loader2 className="size-4 animate-spin" aria-hidden />}
      {t(
        locale,
        status === "error" ? "notifications.subscribeFailed" : "notifications.subscribe",
      )}
    </Button>
  );
}
