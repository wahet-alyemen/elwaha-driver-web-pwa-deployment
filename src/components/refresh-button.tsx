"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { Locale } from "@/i18n";
import { t } from "@/i18n";

// 48px refresh island: re-renders the server feed without new deps.
export function RefreshButton({ locale }: { locale: Locale }) {
  const router = useRouter();
  const [spinning, setSpinning] = useState(false);

  return (
    <Button
      variant="ghost"
      size="icon"
      aria-label={t(locale, "assignments.refresh")}
      onClick={() => {
        setSpinning(true);
        router.refresh();
        setTimeout(() => setSpinning(false), 800);
      }}
    >
      <RefreshCw className={cn("size-5", spinning && "animate-spin")} />
    </Button>
  );
}
