import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { AlertCircle, TriangleAlert, InfoIcon } from "lucide-react";

type AlertVariant = "destructive" | "warning" | "default";

interface ErrorAlertProps {
  error: Error | string | null;
  className?: string;
  variant?: AlertVariant;
  title?: string;
  details?: unknown;
}

function getDetailsMessage(details: unknown): string | null {
  if (!details) return null;
  if (typeof details === "string") return details;
  if (Array.isArray(details))
    return details.map((d) => (typeof d === "string" ? d : JSON.stringify(d))).join(", ");
  if (typeof details === "object") {
    const o = details as Record<string, unknown>;
    if (Array.isArray(o.issues)) return (o.issues as unknown[]).join(", ");
    return null;
  }
  return null;
}

export function ErrorAlert({ error, className, variant = "destructive", title, details }: ErrorAlertProps) {
  if (!error) return null;

  const message = typeof error === "string" ? error : error.message;
  const detailsText = getDetailsMessage(details);

  return (
    <Alert variant={variant} className={className}>
      {variant === "destructive" ? (
        <AlertCircle className="size-4" />
      ) : variant === "warning" ? (
        <TriangleAlert className="size-4" />
      ) : (
        <InfoIcon className="size-4" />
      )}
      {title && <AlertTitle>{title}</AlertTitle>}
      <AlertDescription>
        {message}
        {detailsText && <span className="mt-1 block text-xs opacity-80">{detailsText}</span>}
      </AlertDescription>
    </Alert>
  );
}

export type { AlertVariant };
