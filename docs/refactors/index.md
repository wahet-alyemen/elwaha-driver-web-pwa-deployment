# Refactors — Future Improvements (waha-driver)

Proposals that touch **this app**. Full notes live in the backend docs (`server/waha-server/docs/refactors/`) — pointer only, no duplication.

| Refactor | Note | Touches this app |
|---|---|---|
| Tracking provider abstraction (Flow B) | `server/waha-server/docs/refactors/tracking-provider-abstraction.md` | **The one to watch.** OwnTracks today; Traccar later (after a real-phone spike), native wrapper later (design only). Driver-side impact: the config-link format issued/displayed on `/tracking` changes per provider + the `.otrc` fallback follows the active provider. Parsing/ingestion stay backend-side (`providers/<app>.ts` toolboxes). Flow-A guarantees already landed here: idempotent link reuse, D7 no-bump, `.otrc` fallback |
| Notifications transport (poke+fetch/SSE) | `server/waha-server/docs/decisions/notifications-transport.md` | This app's 10 s bell pulse poll is the smallest polling surface; poke+fetch would replace it like the other apps. Lower priority than customer/admin (driver needs the bell while foreground only) |

Not touching this app today: online payment gateway, cleanup registry, config module, delivery table extraction, orders pipeline file-split.
