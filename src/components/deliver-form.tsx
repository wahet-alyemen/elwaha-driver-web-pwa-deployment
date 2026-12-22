"use client";

import { useActionState, useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Typography } from "@/components/ui/typography";
import { ErrorAlert } from "@/components/error-alert";
import { deliverAction } from "@/lib/delivery/actions";
import type { ActionResult } from "@/lib/auth/actions";
import { useProofPosition } from "@/components/use-proof-position";
import { formatEgp } from "@/lib/money";
import type { Locale } from "@/i18n";
import { t, tErrorCode } from "@/i18n";

const initial: ActionResult = { ok: true };

// GPS stays silent per prototype: the fix attaches via hidden inputs,
// the driver just confirms. Cancel returns to the detail screen.
export function DeliverForm({
  assignmentId,
  total,
  locale,
}: {
  assignmentId: string;
  total: number;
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
      <div className="flex flex-col items-center gap-1 border-y border-border py-3 text-center">
        <Typography variant="label">{t(locale, "deliver.title")}</Typography>
        <Typography variant="display-lg" dir="ltr">
          {formatEgp(total, locale)}
        </Typography>
        <Typography variant="caption">{t(locale, "deliver.collect")}</Typography>
      </div>
      {!state.ok && (
        <ErrorAlert
          error={tErrorCode(locale, state.code)}
          variant={state.code === "BACKEND_UNREACHABLE" ? "warning" : "destructive"}
        />
      )}
      <div className="flex flex-col gap-3">
        <Button type="submit" size="action" variant="success" disabled={pending}>
          {pending && <Loader2 className="size-5 animate-spin" aria-hidden />}
          <Typography variant="label">{t(locale, "detail.confirmDeliver")}</Typography>
        </Button>
        <Button type="button" size="action" variant="secondary" onClick={() => router.back()}>
          <Typography variant="label">{t(locale, "common.cancel")}</Typography>
        </Button>
      </div>
    </form>
  );
}
