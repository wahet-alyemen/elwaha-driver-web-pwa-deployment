"use client";

import { useActionState, useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Typography } from "@/components/ui/typography";
import { Textarea } from "@/components/ui/textarea";
import { ErrorAlert } from "@/components/error-alert";
import { failAction } from "@/lib/delivery/actions";
import type { ActionResult } from "@/lib/auth/actions";
import { useProofPosition } from "@/components/use-proof-position";
import { cn } from "@/lib/utils";
import type { Locale } from "@/i18n";
import { t, tErrorCode } from "@/i18n";

const initial: ActionResult = { ok: true };

const REASONS = [
  "CUSTOMER_ABSENT",
  "WRONG_ADDRESS",
  "REFUSED",
  "SITE_CLOSED",
  "OTHER",
] as const;

export function FailForm({
  assignmentId,
  locale,
}: {
  assignmentId: string;
  locale: Locale;
}) {
  const router = useRouter();
  const fix = useProofPosition(true);
  const [state, formAction, pending] = useActionState(failAction, initial);
  const [submitted, setSubmitted] = useState(false);
  const [reason, setReason] = useState<string>("CUSTOMER_ABSENT");

  useEffect(() => {
    if (submitted && state.ok) router.push("/");
  }, [state, submitted, router]);

  return (
    <form
      action={formAction}
      onSubmit={() => setSubmitted(true)}
      className="flex flex-col gap-3"
    >
      <input type="hidden" name="assignmentId" value={assignmentId} />
      {fix.status === "ready" && (
        <>
          <input type="hidden" name="proofLat" value={fix.lat} />
          <input type="hidden" name="proofLng" value={fix.lng} />
          <input type="hidden" name="proofAccuracy" value={fix.accuracy} />
        </>
      )}
      <Typography variant="label">{t(locale, "fail.reasonLabel")}</Typography>
      <div className="flex flex-col gap-2" role="radiogroup">
        {REASONS.map((r) => (
          <label
            key={r}
            className={cn(
              "flex min-h-(--touch-min) cursor-pointer items-center gap-3 rounded-lg border px-4",
              reason === r ? "border-primary bg-muted" : "border-border",
            )}
          >
            <input
              type="radio"
              name="failureReason"
              value={r}
              checked={reason === r}
              onChange={() => setReason(r)}
              className="size-5 accent-current"
            />
            <Typography variant="body">{t(locale, `fail.${r}`)}</Typography>
          </label>
        ))}
      </div>
      {reason === "OTHER" && (
        <div className="flex flex-col gap-2">
          <Typography variant="label">{t(locale, "fail.noteLabel")}</Typography>
          <Textarea
            name="failureNote"
            placeholder={t(locale, "fail.notePlaceholder")}
            rows={3}
            required
          />
        </div>
      )}
      <Typography variant="caption">
        {fix.status === "ready"
          ? t(locale, "detail.locationAttached")
          : fix.status === "locating"
            ? t(locale, "detail.locating")
            : t(locale, "detail.locationUnavailable")}
      </Typography>
      {!state.ok && <ErrorAlert error={tErrorCode(locale, state.code)} />}
      <Button type="submit" size="action" variant="destructive" disabled={pending}>
        <Typography variant="label">{t(locale, "detail.confirmFail")}</Typography>
      </Button>
    </form>
  );
}
