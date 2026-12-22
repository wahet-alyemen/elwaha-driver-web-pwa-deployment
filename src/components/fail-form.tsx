"use client";

import { useActionState, useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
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
  const [note, setNote] = useState("");
  const [noteError, setNoteError] = useState(false);

  useEffect(() => {
    if (submitted && state.ok) router.push("/");
  }, [state, submitted, router]);

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    if (reason === "OTHER" && !note.trim()) {
      e.preventDefault();
      setNoteError(true);
      return;
    }
    setNoteError(false);
    setSubmitted(true);
  }

  return (
    <form action={formAction} onSubmit={handleSubmit} className="flex flex-col gap-3">
      <input type="hidden" name="assignmentId" value={assignmentId} />
      {fix.status === "ready" && (
        <>
          <input type="hidden" name="proofLat" value={fix.lat} />
          <input type="hidden" name="proofLng" value={fix.lng} />
          <input type="hidden" name="proofAccuracy" value={fix.accuracy} />
        </>
      )}
      <Typography variant="label">{t(locale, "fail.reasonLabel")}</Typography>
      <div className="flex flex-col gap-3" role="radiogroup">
        {REASONS.map((r) => (
          <label
            key={r}
            className={cn(
              "flex min-h-(--touch-action) cursor-pointer items-center gap-3 rounded-lg border px-4",
              reason === r ? "border-2 border-foreground" : "border-border",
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
            value={note}
            onChange={(e) => {
              setNote(e.target.value);
              if (e.target.value.trim()) setNoteError(false);
            }}
            placeholder={t(locale, "fail.notePlaceholder")}
            rows={3}
            aria-invalid={noteError}
          />
          {noteError && (
            <Typography variant="caption" className="text-destructive">
              {t(locale, "fail.noteRequired")}
            </Typography>
          )}
        </div>
      )}
      {!state.ok && (
        <ErrorAlert
          error={tErrorCode(locale, state.code)}
          variant={state.code === "BACKEND_UNREACHABLE" ? "warning" : "destructive"}
        />
      )}
      <Button
        type="submit"
        size="action"
        variant="destructive"
        disabled={pending || reason === ""}
      >
        {pending && <Loader2 className="size-5 animate-spin" aria-hidden />}
        <Typography variant="label">{t(locale, "detail.confirmFail")}</Typography>
      </Button>
    </form>
  );
}
