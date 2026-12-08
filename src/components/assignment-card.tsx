import { MapPin } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Typography } from "@/components/ui/typography";
import { AssignmentStateChip, type AssignmentState } from "@/components/status-chip";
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

// Whole card is one >= 48px target. On-trip cards get the 2px blue border
// so the active job stands out in the list.
export function AssignmentCard({
  assignment,
  locale,
  href,
  highlight = false,
}: {
  assignment: AssignmentSummary;
  locale: Locale;
  href?: string;
  highlight?: boolean;
}) {
  const inner = (
    <>
      <CardHeader>
        <div className="flex items-center justify-between gap-3">
          <CardTitle>
            {t(locale, "assignments.order")} #{assignment.orderNumber}
          </CardTitle>
          <AssignmentStateChip state={assignment.state} locale={locale} />
        </div>
      </CardHeader>
      <CardContent className="flex flex-col gap-1">
        <span className="flex items-start gap-2">
          <MapPin className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
          <Typography variant="body" className="font-semibold">
            {assignment.addressLine}
          </Typography>
        </span>
        {assignment.zoneName && (
          <Typography variant="body-sm" className="ps-6 text-muted-foreground">
            {assignment.zoneName}
          </Typography>
        )}
        {assignment.state === "assigned" && assignment.orderStatus != null && (
          <Typography
            variant="caption"
            className={cn(
              "ps-6 font-semibold",
              assignment.orderStatus === "READY_FOR_PICKUP"
                ? "text-success"
                : "text-muted-foreground",
            )}
          >
            {assignment.orderStatus === "READY_FOR_PICKUP"
              ? t(locale, "assignments.ready")
              : t(locale, "assignments.preparing")}
          </Typography>
        )}
      </CardContent>
    </>
  );
  const frame = highlight ? "border-2 border-info" : undefined;
  if (!href)
    return <Card className={frame}>{inner}</Card>;
  return (
    <Card className={cn("p-0", frame)}>
      <a
        href={href}
        className="flex min-h-(--touch-action) flex-col justify-center gap-4 p-4"
      >
        {inner}
      </a>
    </Card>
  );
}
