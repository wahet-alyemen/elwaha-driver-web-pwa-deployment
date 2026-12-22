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

* `/tracking` is the device-setup surface: it requests a provider **link payload** from the backend (D6) and renders it generically — the component never branches on provider name. OwnTracks is primary (last-used provider persists in `localStorage`, default OwnTracks); **Traccar is the fallback** when OwnTracks never confirms. Request-on-fire: Connect / Reopen / Try-other always request a fresh payload (backend reuse <5 min makes it bump-free); a restored saved payload is display-only and is never fired.
* Waiting UX (locked flow): 0–60s shows only the disabled timer button (poll every 5s). At 60s with no contact, the timer button is **replaced** by two actions — Open tracking app again (primary; opens the app main screen only, no import, no backend call) + Try the other app. Traccar-as-current swaps in its Start secondary action as primary instead of Open-again. Install links and manual setup live in collapsed page sections below the card; Reset tracking setup (backend bump + clear) is a tiny page-foot text with tap-again confirm — admin/dev recovery, not a driver action.
* Manual setup (steps, copyable fields, `.otrc` download fallback) is fallback-only: it appears in its section on deep-link miss, failed phase, stuck (45s no attempt), or the 60s fallback — never during the initial wait. Install auto-opens only on a missed deep link: the store is the only place Play Store belongs.
* Status is three-state (`connected | not_connected | stopped`, stopped wins) from the backend D7 poll; Stop parks the page idle (marker survives remount) until Connect re-issues.
* Location points themselves are sent by the **driver's phone tracker app (OwnTracks or Traccar) directly to the backend** — the PWA never proxies pings; it only manages the link and reads status.
* Rules truth: `server/waha-server/docs/testing/delivery-tracking.md` (link lifecycle, ingestion, staleness) and the last-mile docs. Known PWA limits and the native upgrade: [`IMPROVEMENTS.md`](./IMPROVEMENTS.md).

## The rules you must not break

1. **No BFF routes** — new backend interactions go through Server Actions + `api-client.ts`; adding `src/app/api/**` routes here would be a new pattern, not an extension.
2. **Render never refreshes** — same as every app; the proxy and Server Actions are the only refresh sites (`lib/auth/refresh.ts` header documents this).
3. **`API_URL` stays server-side** — the driver phone browser must never learn the backend origin.
4. **One poller rule** — `<Notifier/>` is the only notifications poll (10 s); components read the pulse store, never refetch on their own.
5. **`buildConfig()` values are frozen, cadence is backend-driven** — per-provider config values (`locatorInterval`, `ignoreInaccurateLocations`, `locked: true`, the 30 m floor, Traccar config keys) are field-tuned device behavior owned by the backend toolboxes, not refactor material here. Intervals come from the shared hardcoded backend cadence (`TRACKING_CADENCE_SECONDS = 30`, `server/waha-server/src/delivery/delivery.config.ts`); the PWA never sets intervals (`server/waha-server/docs/refactors/tracking-provider-abstraction.md`).

## Tracking providers (landed) and the native future

The provider abstraction has landed: the backend owns one toolbox per app (`providers/<app>.ts` — OwnTracks, Traccar; env-gated allowlist/parsers), and **the config-link format this app displays/issues follows the active provider's payload** (OwnTracks `owntracks:///config?inline=…`, Traccar `org.traccar.client://config?…` + Start secondary); the `.otrc`/manual fallback follows the active provider too. Parsing and ingestion stay backend-side; the PWA picks the link shape from the backend's response — nothing else changes per provider.

Next step is a first-party native app (backend contract ready — `server/waha-server/docs/refactors/tracking-native-wrapper-design.md`). The PWA flow's admitted limits and the upgrade costs ($25 one-time Google Play, $99/yr Apple) are recorded in [`IMPROVEMENTS.md`](./IMPROVEMENTS.md).
