"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { Locale } from "@/i18n";
import { t } from "@/i18n";

// 48px refresh island: re-renders the server feed via a real transition,
// so the spinner tracks the actual reload instead of a fixed timer.
export function RefreshButton({ locale }: { locale: Locale }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  function handleRefresh() {
    startTransition(() => {
      router.refresh();
    });
  }

  return (
    <Button
      variant="ghost"
      size="icon"
      aria-label={t(locale, "assignments.refresh")}
      onClick={handleRefresh}
      disabled={pending}
    >
      <RefreshCw className={cn("size-5", pending && "animate-spin")} />
    </Button>
  );
}
