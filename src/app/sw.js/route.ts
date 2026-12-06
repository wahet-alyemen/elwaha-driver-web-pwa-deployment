import { NextResponse } from "next/server";

// Serves the driver service worker from /sw.js (same URL the proxy matcher
// already excludes from session rotation). A route — not public/sw.js — so
// the VAPID public key injects server-side at serve time; the worker itself
// can never call server actions or read cookies.
// Scope: registering /sw.js gives scope /, notification taps deep-link
// anywhere in the app.

// __VAPID_PUBLIC_KEY__ is replaced below. Everything else is static worker
// code — keep ${} out of the template (it is a plain string, not evaluated).
const SW_TEMPLATE = `
const VAPID_PUBLIC_KEY = "__VAPID_PUBLIC_KEY__";

function urlBase64ToUint8Array(base64String) {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) outputArray[i] = rawData.charCodeAt(i);
  return outputArray;
}

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = {};
  }
  const title = data.title || "Waha Driver";
  const body = data.body || "";
  const inner = data.data || {};
  // Drivers only receive actionable pushes (assign / stuck) — every push is
  // sticky with vibration. The urgency headers live on the wire, not in the
  // payload, so the worker cannot distinguish INFO from URGENT.
  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      icon: "/icons/icon-192.png",
      badge: "/icons/icon-192.png",
      tag: inner.assignmentId || inner.orderId || "waha-driver",
      renotify: true,
      requireInteraction: true,
      vibrate: [200, 100, 200],
      data: inner,
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const inner = event.notification.data || {};
  const url = inner.assignmentId ? "/tasks/" + inner.assignmentId : "/notifications";
  event.waitUntil(
    (async () => {
      const clients = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      for (const c of clients) {
        if ("focus" in c) {
          try {
            await c.focus();
            if ("navigate" in c && c.url !== url) await c.navigate(url);
            return;
          } catch {}
        }
      }
      await self.clients.openWindow(url);
    })(),
  );
});

// Browser rotated the subscription on its own (usually while the PWA is
// closed). Re-subscribe locally, then tell open pages to sync the new
// endpoint+keys to the backend — the worker has no auth of its own.
self.addEventListener("pushsubscriptionchange", (event) => {
  event.waitUntil(
    (async () => {
      try {
        const sub = await self.registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY),
        });
        const clients = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
        for (const c of clients) c.postMessage({ type: "PUSH_SUBSCRIPTION_CHANGED", subscription: sub.toJSON() });
      } catch {}
    })(),
  );
});
`;

export async function GET() {
  const key = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? "";
  const body = SW_TEMPLATE.replaceAll("__VAPID_PUBLIC_KEY__", key);
  return new NextResponse(body, {
    headers: {
      "Content-Type": "application/javascript; charset=utf-8",
      "Cache-Control": "no-cache, no-store, must-revalidate",
      "Service-Worker-Allowed": "/",
    },
  });
}
