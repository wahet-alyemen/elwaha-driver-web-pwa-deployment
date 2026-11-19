import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Typography } from "@/components/ui/typography";
import { AssignmentStateChip, type AssignmentState } from "@/components/status-chip";
import type { Locale } from "@/i18n";
import { t } from "@/i18n";

export interface AssignmentSummary {
  id: string;
  state: AssignmentState;
  orderNumber: string;
  addressLine: string;
  zoneName?: string | null;
}

// Whole card is one >= 48px target: tapping opens the detail (Chunk 2 wires it).
export function AssignmentCard({
  assignment,
  locale,
}: {
  assignment: AssignmentSummary;
  locale: Locale;
}) {
  return (
    <Card>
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
    </Card>
  );
}
