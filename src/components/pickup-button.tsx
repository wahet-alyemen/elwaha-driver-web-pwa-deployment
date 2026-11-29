"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Typography } from "@/components/ui/typography";
import { ErrorAlert } from "@/components/error-alert";
import { pickupAction } from "@/lib/delivery/actions";
import type { Locale } from "@/i18n";
import { t, tErrorCode } from "@/i18n";

export function PickupButton({
  assignmentId,
  locale,
}: {
  assignmentId: string;
  locale: Locale;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [errorCode, setErrorCode] = useState<string | undefined>();

  function handleClick() {
    setErrorCode(undefined);
    startTransition(async () => {
      try {
        const res = await pickupAction(assignmentId);
        if (res.ok) router.refresh();
        else setErrorCode(res.code);
      } catch {
        setErrorCode("BACKEND_UNREACHABLE");
      }
    });
  }

  return (
    <div className="flex flex-col gap-3">
      {errorCode && (
        <ErrorAlert
          error={tErrorCode(locale, errorCode)}
          variant={errorCode === "BACKEND_UNREACHABLE" ? "warning" : "destructive"}
        />
      )}
      <Button size="action" onClick={handleClick} disabled={pending}>
        {pending && <Loader2 className="size-5 animate-spin" aria-hidden />}
        <Typography variant="label">
          {t(locale, "detail.confirmPickup")}
        </Typography>
      </Button>
    </div>
  );
}
