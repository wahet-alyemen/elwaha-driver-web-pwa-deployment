import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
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
}

// Whole card is one >= 48px target: taps open the detail.
export function AssignmentCard({
  assignment,
  locale,
  href,
}: {
  assignment: AssignmentSummary;
  locale: Locale;
  href?: string;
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
        {assignment.zoneName && <CardDescription>{assignment.zoneName}</CardDescription>}
      </CardHeader>
      <CardContent>
        <Typography variant="body-sm" className="text-muted-foreground">
          {assignment.addressLine}
        </Typography>
      </CardContent>
    </>
  );
  if (!href) return <Card>{inner}</Card>;
  return (
    <Card className="p-0">
      <a
        href={href}
        className={cn("flex min-h-(--touch-action) flex-col justify-center gap-4 p-4")}
      >
        {inner}
      </a>
    </Card>
  );
}
