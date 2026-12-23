# waha-driver — Driver PWA

Next.js PWA (Arabic-first, RTL) for Wahat Elymin delivery drivers: daily tasks, pickup/deliver/fail actions, live location tracking (OwnTracks primary, Traccar fallback — backend-issued provider payloads), notifications. Talks to the Nest backend through **Server Actions + a server-side API client** — there are no BFF route handlers in this app at all; the browser never calls the backend directly.

Session policy is the all-apps one (this app applied it first): `docs/shared/SESSION_POLICY.md` (workspace root `docs/`).

## Run it

```bash
pnpm install
cp .env.example .env.local   # fill API_URL
pnpm dev                     # → http://localhost:3000
```

Requires the backend running (default `http://localhost:3001/api` via `src/lib/api/config.ts`). `.env.example` is self-documenting; `API_URL` is **server-side only** — the browser never sees the backend origin.

## What you should see

- `/login` → driver phone + password (staff credential, argon2-seeded).
- Home → today's tasks (`/tasks/[id]` with pickup/deliver/fail actions).
- `/tracking` → tracking connect page (provider config link issue + `.otrc`/manual fallback in collapsed sections + status poller).
- `/notifications` → bell pulse (unread + unacked).
- Installable as a PWA (`manifest.ts` — standalone, RTL, Arabic name "Waha Driver — سائق واحة"; `sw.js` service worker).

## Where deeper truths live

* Session/refresh policy: `docs/shared/SESSION_POLICY.md` · backend rotation truth: `server/waha-server/docs/testing/auth.md` (refresh section).
* Tracking (device setup, ping rules, driver lifecycle): `server/waha-server/docs/testing/delivery-tracking.md` + the last-mile testing docs.
* Architecture: [`ARCHITECTURE.md`](./ARCHITECTURE.md) · future changes: `refactors/index.md` (this repo).
* Known tracking limits + native upgrade: [`IMPROVEMENTS.md`](./IMPROVEMENTS.md) (workspace tracker: `docs/IMPROVEMENTS/IMPROVEMENTS.md`).
