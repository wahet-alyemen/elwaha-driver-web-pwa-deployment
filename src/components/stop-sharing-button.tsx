"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Typography } from "@/components/ui/typography";
import { ErrorAlert } from "@/components/error-alert";
import { stopSharingAction } from "@/lib/delivery/actions";
import type { Locale } from "@/i18n";
import { t, tErrorCode } from "@/i18n";

// D8: bumps trackingTokenVersion — later pings 401. Shown on started
// tickets next to deliver/fail (Chunk 3 adds the OwnTracks-side step).
export function StopSharingButton({ locale }: { locale: Locale }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [done, setDone] = useState(false);
  const [errorCode, setErrorCode] = useState<string | undefined>();

  function handleClick() {
    setErrorCode(undefined);
    startTransition(async () => {
      try {
        const res = await stopSharingAction();
        if (res.ok) {
          setDone(true);
          router.refresh();
        } else setErrorCode(res.code);
      } catch {
        setErrorCode("BACKEND_UNREACHABLE");
      }
    });
  }

  if (done)
    return (
      <div className="flex flex-col gap-3">
        <Button size="action" variant="outline" disabled>
          <Typography variant="label">
            {t(locale, "assignments.stopSharing")}
          </Typography>
        </Button>
        <Typography variant="caption" className="text-center text-muted-foreground">
          {t(locale, "assignments.sharingStopped")}
        </Typography>
      </div>
    );

  return (
    <div className="flex flex-col gap-3">
      {errorCode && (
        <ErrorAlert
          error={tErrorCode(locale, errorCode)}
          variant={errorCode === "BACKEND_UNREACHABLE" ? "warning" : "destructive"}
        />
      )}
      <Button size="action" variant="outline" onClick={handleClick} disabled={pending}>
        {pending && <Loader2 className="size-5 animate-spin" aria-hidden />}
        <Typography variant="label">
          {t(locale, "assignments.stopSharing")}
        </Typography>
      </Button>
    </div>
  );
}
