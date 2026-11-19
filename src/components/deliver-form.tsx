"use client";

import { useActionState } from "react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Typography } from "@/components/ui/typography";
import { ErrorAlert } from "@/components/error-alert";
import { deliverAction } from "@/lib/delivery/actions";
import type { ActionResult } from "@/lib/auth/actions";
import { useProofPosition } from "@/components/use-proof-position";
import type { Locale } from "@/i18n";
import { t, tErrorCode } from "@/i18n";

const initial: ActionResult = { ok: true };

export function DeliverForm({
  assignmentId,
  locale,
}: {
  assignmentId: string;
  locale: Locale;
}) {
  const router = useRouter();
  const fix = useProofPosition(true);
  const [state, formAction, pending] = useActionState(deliverAction, initial);
  const [submitted, setSubmitted] = useState(false);

  useEffect(() => {
    if (submitted && state.ok) router.push("/");
  }, [state, submitted, router]);

  return (
    <form action={formAction} onSubmit={() => setSubmitted(true)} className="flex flex-col gap-3">
      <input type="hidden" name="assignmentId" value={assignmentId} />
      {fix.status === "ready" && (
        <>
          <input type="hidden" name="proofLat" value={fix.lat} />
          <input type="hidden" name="proofLng" value={fix.lng} />
          <input type="hidden" name="proofAccuracy" value={fix.accuracy} />
        </>
      )}
      <Typography variant="caption">
        {fix.status === "ready"
          ? t(locale, "detail.locationAttached")
          : fix.status === "locating"
            ? t(locale, "detail.locating")
            : t(locale, "detail.locationUnavailable")}
      </Typography>
      {!state.ok && (
        <ErrorAlert
          error={tErrorCode(locale, state.code)}
        />
      )}
      <Button type="submit" size="action" variant="success" disabled={pending}>
        <Typography variant="label">{t(locale, "detail.confirmDeliver")}</Typography>
      </Button>
    </form>
  );
}
