import type { TrackStateCookie } from "./actions";

// Decision 4: cheap last-known state, computed outside the component
// (React purity rule forbids Date.now() in render).
export function resolveRowState(
  track: TrackStateCookie | null,
  hasStartedOpen: boolean,
): "LIVE" | "STALE" | "LOST" {
  const fresh =
    track !== null && Date.now() - new Date(track.at).getTime() < 3 * 60_000;
  if (fresh && track.live) return "LIVE";
  if (hasStartedOpen) return "STALE";
  return "LOST";
}
