"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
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
      const res = await stopSharingAction();
      if (res.ok) {
        setDone(true);
        router.refresh();
      } else setErrorCode(res.code);
    });
  }

  if (done) return null;

  return (
    <div className="flex flex-col gap-3">
      {errorCode && <ErrorAlert error={tErrorCode(locale, errorCode)} />}
      <Button size="action" variant="outline" onClick={handleClick} disabled={pending}>
        <Typography variant="label">
          {t(locale, "assignments.stopSharing")}
        </Typography>
      </Button>
    </div>
  );
}
