# Improvements — known limits of the tracking flow, and the native upgrade

Status: current. This file admits what the PWA tracking flow cannot do, and
records the planned upgrade. Workspace tracker: `docs/IMPROVEMENTS/IMPROVEMENTS.md` (central record: `docs/IMPROVEMENTS/native-driver-app.md`).

## What the flow is today

The backend abstracts tracking providers (one toolbox per app:
`providers/<app>.ts` in `server/waha-server`). The driver PWA renders whatever
payload the backend issues — no provider branching in the PWA. OwnTracks is
the primary app; Traccar is the fallback when OwnTracks never confirms.
Points are sent by the phone's tracker app directly to the backend; the PWA
only issues the config link and reads status.

## Limitations we admit (browser/PWA bound — not fixable in the web app)

* **Import is not activation.** Approving the config import in OwnTracks (or
  Traccar) does not guarantee the background service keeps sending. After
  Apply, Android returns the driver to the PWA — the PWA has no return-URL
  control over that.
* **The browser cannot start the tracker service remotely.** Connect can only
  open a deep link and wait. Traccar import never starts sending — a separate
  Start action/tap is required. There is no reliable browser path to force
  the service on.
* **Android background kill.** Drivers (and the OS battery policy) can kill
  the tracker service silently. The documented recovery is opening the
  tracker app's main screen so its service re-binds — a manual step the
  driver must discover. The PWA surfaces **Open tracking app again** at 60s
  for exactly this; it cannot do the re-bind itself.
* **Deep-link opening is browser-dependent.** The same intent can open the
  app on one browser/device and detour to the Play Store on another (already
  observed). The PWA can only detect a miss (~1.5s visibility check) and then
  show the install links — it cannot guarantee a direct open. The
  MAIN/LAUNCHER intent form used by Open-again is **device-unverified**.
* **Weak GPS indoors is discarded by design.** Fixes worse than 30 m are
  never stored (server floor, frozen). Indoors this reads as "still trying"
  until the driver steps outside — correct data, confusing experience.
* **Manual phone settings are part of the flow.** Allowing external config
  import and unrestricted battery are required phone settings. Every driver
  must be trained through them; support failures usually land here.

These limits are properties of a browser page driving third-party tracker
apps. No PWA iteration removes them — they narrow with better hints, timers,
and fallbacks (below), and they end with a first-party app.

## The upgrade: native driver app (planned, backend-ready)

Migrate tracking into a native wrapper app (the design contract:
`server/waha-server/docs/refactors/tracking-native-wrapper-design.md`).
The wrapper owns the foreground location service, permission flow, and
offline queue, and sends points directly with the tracking JWT as Bearer.
Server side stays: same JWT, same shared ingest policy, same D7 status —
the backend change is one new toolbox slot (`providers/native.ts`), exactly
the seam the provider abstraction was built for.

For the driver this removes the whole failure class above: no import dialog,
no second app to reopen, no Start tap in someone else's app, no
browser-dependent deep links. One app, tracking just works — the least
training of any option.

## Cost

| Gate | Cost | When |
|---|---|---|
| Google Play developer account | **$25 one-time** (lifetime, no annual fee) | Once, before first Android store build |
| Apple Developer Program | **$99/year** (annual) | Every year, before first iOS store build (a Mac/cloud builder is also needed for iOS) |

## Until then (interim mitigations, shipped)

* At 60s with no confirmation, the bottom bar is exactly two actions:
  **Open tracking app again** (primary) + **Try the other app**.
* Connect/Reopen always fresh-issue through the backend (request-on-fire);
  the 5-minute reuse window makes repeat taps bump-free.
* Install links and manual setup live in collapsed page sections — out of
  the driving surface. Reset (token nuke) is a small foot text with a
  tap-again confirm, for admins/developers.
* Poll every 5s while connecting, so LIVE appears as soon as the first
  stored point lands.

## Not yet proven on device

* Open-again direct open (MAIN/LAUNCHER intent) on the driver phones.
* Traccar `accuracy=highest` point quality on a real phone.
* Swipe-killed OwnTracks re-binding after Open-again, in the field.
