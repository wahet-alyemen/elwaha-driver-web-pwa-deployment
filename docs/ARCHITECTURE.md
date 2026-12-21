# waha-driver — Architecture

How the driver PWA is put together. Companion: [`README.md`](./README.md) (run it). The session model is the all-apps policy applied driver-style; this file records *this app's* shape.

## The app's one big difference: Server Actions, not BFF routes

This app has **no `src/app/api/**` route handlers** (no BFF group tree like the customer app). Two server-side paths instead:

```
1. Server Actions ("use server", src/lib/{delivery,notifications,auth}/actions.ts):
   driver taps a button → Server Action → server-side fetch via
   src/lib/api/api-client.ts (Bearer + API_URL, server-side only)
   → revalidatePath("/tracking") etc. keep the UI in sync

2. src/proxy.ts (edge, same shape as the other apps):
   early access-token rotation (< margin) + cookie merge on page requests
```

`api-client.ts` carries the same failure classes as everywhere: dead session → 401 surfaced (cookies cleared by the session owners); transient → `503 BACKEND_UNREACHABLE`, cookies kept.

## Layers

| Layer | Path | Role |
|---|---|---|
| Edge proxy | `src/proxy.ts` | proactive rotation pre-render (`lib/auth/constants.ts` is proxy-safe — no `next/headers`) |
| Pages | `src/app/{login, tasks/[id], tracking, history, notifications}` | Arabic RTL shell |
| Server Actions | `src/lib/delivery/actions.ts` | `pickupAction`, `deliverAction`, `failAction`, `stopSharingAction`, `connectAction` (D6 config issue, bumps `trackingTokenVersion`), `pollStatusAction`, `pingSessionAction`, track-state cookie helpers |
| Server Actions | `src/lib/notifications/actions.ts` + `pulse-store.ts` | bell pulse: one 10 s poll total (`<Notifier/>` in the root layout writes, `<BellButton/>` reads via `useSyncExternalStore`) |
| API client | `src/lib/api/{config.ts, api-client.ts}` | server-side backend access (`API_URL`, Bearer, 503 semantics) |
| Session | `src/lib/auth/*` (`rotate.ts`, `refresh.ts`, `cookies.ts`, `session.ts`) | one `rotateSession()`; refresh lives in the proxy + Server Actions only — never render |
| PWA | `manifest.ts`, `public/sw.js`, `public/icons/` | installability (standalone, RTL, ar) |

## Tracking (the domain this app exists for)

* `/tracking` is the device-setup surface: issues the **OwnTracks config link** (D6 — idempotent reuse ~5 min, version bump when reuse is closed), offers the **`.otrc` file download fallback** (raw OwnTracks JSON from the backend), and runs a status poller (`TrackingPoller`) for link liveness.
* Location points themselves are sent by the **driver's phone app (OwnTracks) directly to the backend** — the PWA never proxies pings; it only manages the link and reads status.
* Rules truth: `server/waha-server/docs/testing/delivery-tracking.md` (link lifecycle, ingestion, staleness) and the last-mile docs.

## The rules you must not break

1. **No BFF routes** — new backend interactions go through Server Actions + `api-client.ts`; adding `src/app/api/**` routes here would be a new pattern, not an extension.
2. **Render never refreshes** — same as every app; the proxy and Server Actions are the only refresh sites (`lib/auth/refresh.ts` header documents this).
3. **`API_URL` stays server-side** — the driver phone browser must never learn the backend origin.
4. **One poller rule** — `<Notifier/>` is the only notifications poll (10 s); components read the pulse store, never refetch on their own.
5. **`buildConfig()` values are frozen** — `locatorInterval`, `ignoreInaccurateLocations`, `locked: true`, the 30 m floor are field-tuned device behavior, not refactor material (`server/waha-server/docs/refactors/tracking-provider-abstraction.md`).

## Future: tracking providers

The backend owns a provider-abstraction refactor (OwnTracks today; Traccar/native later — `server/waha-server/docs/refactors/tracking-provider-abstraction.md`). Driver-side impact when it lands: **the config-link format this app displays/issues changes per provider** (OwnTracks `owntracks:///config?inline=…` today) and the `.otrc` fallback follows the active provider; parsing and ingestion stay backend-side. The `providers/<app>.ts` toolbox model means one file per provider — the PWA picks the right link shape from the backend's response, nothing else changes.
