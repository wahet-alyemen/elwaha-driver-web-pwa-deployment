import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Typography } from "@/components/ui/typography";
import type { AssignmentState } from "@/components/status-chip";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";
import type { Locale } from "@/i18n";
import { t } from "@/i18n";

export interface AssignmentSummary {
  id: string;
  state: AssignmentState;
  orderNumber: string;
  addressLine: string;
  zoneName?: string | null;
  /** Raw order status while Assigned (READY_FOR_PICKUP vs still cooking). */
  orderStatus?: string | null;
}

// Card reads in the driver's decision order: which job, then what do I do
// now (cue pill in the state color), then where (address is the hero line).
// The 2px border carries the same state color, so the list scans by border.
export function AssignmentCard({
  assignment,
  locale,
  href,
}: {
  assignment: AssignmentSummary;
  locale: Locale;
  href?: string;
}) {
  const started = assignment.state === "started";
  const ready =
    assignment.state === "assigned" && assignment.orderStatus === "READY_FOR_PICKUP";
  const chip = started
    ? { variant: "info" as const, label: t(locale, "status.started") }
    : ready
      ? { variant: "success" as const, label: t(locale, "assignments.ready") }
      : { variant: "warning" as const, label: t(locale, "assignments.preparing") };
  const chipCls = "h-7 gap-1.5 px-3 text-[13px] font-bold";
  const cue = started
    ? "assignments.cueStarted"
    : ready
      ? "assignments.cueReady"
      : "assignments.cuePreparing";
  const cueClasses = started
    ? "border-info bg-background text-info"
    : ready
      ? "border-success bg-background text-success"
      : "border-warning bg-warning/15 text-warning-foreground";
  // The list only ever shows open jobs: started / ready / preparing.
  const frame = started
    ? "border-2 border-info"
    : ready
      ? "border-2 border-success"
      : "border-2 border-warning";
  const Chevron = locale === "ar" ? ChevronLeft : ChevronRight;

  const inner = (
    <>
      <div className="flex items-center justify-between gap-2">
        <Typography variant="body-sm" className="font-bold" dir="ltr">
          #{assignment.orderNumber}
        </Typography>
        <Badge variant={chip.variant} className={chipCls}>{chip.label}</Badge>
      </div>
      <span
        className={cn(
          "inline-flex w-fit items-center rounded-full border px-3 py-1 text-[0.8125rem] leading-tight font-bold",
          cueClasses,
        )}
      >
        {t(locale, cue)}
      </span>
      <Typography variant="h3" className="text-xl font-extrabold" dir="auto">
        {assignment.addressLine || "—"}
      </Typography>
      <div className="flex items-center justify-between gap-2 text-sm text-muted-foreground">
        <Typography variant="body-sm" className="text-muted-foreground">
          {assignment.zoneName}
        </Typography>
        <Chevron className="size-4 shrink-0" aria-hidden />
      </div>
    </>
  );
  if (!href)
    return <Card className={cn("p-0", frame)}>{inner}</Card>;
  return (
    <Card className={cn("p-0", frame)}>
      <a href={href} className="flex min-h-(--touch-action) flex-col gap-2.5 p-4">
        {inner}
      </a>
    </Card>
  );
}
