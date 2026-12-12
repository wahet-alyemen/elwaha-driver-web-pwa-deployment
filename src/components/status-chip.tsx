import { Badge } from "@/components/ui/badge";
import type { Locale } from "@/i18n";
import { t } from "@/i18n";

// Assignment lifecycle chip + live-tracking chip. Status colors are the
// shared tokens from styles/tokens.css (same as Day-5 admin map).
export type AssignmentState = "assigned" | "started" | "closed";
export type TrackState = "LIVE" | "STALE" | "LOST";

export function AssignmentStateChip({ state, locale }: { state: AssignmentState; locale: Locale }) {
  const map = {
    assigned: { variant: "warning", label: t(locale, "status.assigned") },
    started: { variant: "info", label: t(locale, "status.started") },
    closed: { variant: "success", label: t(locale, "status.closed") },
  } as const;
  const { variant, label } = map[state];
  return <Badge variant={variant}>{label}</Badge>;
}

export function TrackStateChip({ state, locale }: { state: TrackState; locale: Locale }) {
  const map = {
    LIVE: "success",
    STALE: "warning",
    LOST: "lost",
  } as const;
  const labels = {
    LIVE: t(locale, "assignments.trackLive"),
    STALE: t(locale, "assignments.trackStale"),
    LOST: t(locale, "assignments.trackLost"),
  } as const;
  return <Badge variant={map[state]}>{labels[state]}</Badge>;
}
