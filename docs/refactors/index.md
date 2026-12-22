# Refactors — Future Improvements (waha-driver)

Proposals that touch **this app**. Full notes live in the backend docs (`server/waha-server/docs/refactors/`) — pointer only, no duplication.

| Refactor | Note | Touches this app |
|---|---|---|
| Tracking provider abstraction (Flow B) — **DONE** | `server/waha-server/docs/refactors/tracking-provider-abstraction.md` | Landed: generic payload renderer on `/tracking`, OwnTracks primary + Traccar fallback (60s Open-again/Try-other swap), request-on-fire, three-state D7. The config-link format and the `.otrc` fallback follow the active provider's payload; parsing/ingestion stay backend-side (`providers/<app>.ts` toolboxes). Flow-A guarantees hold: idempotent link reuse, D7 no-bump, `.otrc` fallback |
| Native driver app (upgrade tracking out of the PWA) | `server/waha-server/docs/refactors/tracking-native-wrapper-design.md` + [`../IMPROVEMENTS.md`](../IMPROVEMENTS.md) | Planned: first-party app owns the foreground service — removes import/Open-again/Start-tap failure classes. Backend contract ready (one new toolbox slot). Cost gates: Google Play **$25 one-time**, Apple **$99/yr**. PWA limits admitted in `IMPROVEMENTS.md` |
| Notifications transport (poke+fetch/SSE) | `server/waha-server/docs/decisions/notifications-transport.md` | This app's 10 s bell pulse poll is the smallest polling surface; poke+fetch would replace it like the other apps. Lower priority than customer/admin (driver needs the bell while foreground only) |

Not touching this app today: online payment gateway, cleanup registry, config module, delivery table extraction, orders pipeline file-split.
