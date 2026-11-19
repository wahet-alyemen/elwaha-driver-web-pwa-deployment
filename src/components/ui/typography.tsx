import * as React from "react";

import { cn } from "@/lib/utils";

// Central text primitive: every text node in screens goes through this.
// Cairo/Arabic handling comes from the font stack + dir attribute —
// never branch fonts by locale at the call site.
const variantClasses = {
  "display-lg": "text-3xl leading-tight font-bold",
  h1: "text-2xl leading-snug font-bold",
  h2: "text-xl leading-snug font-semibold",
  h3: "text-lg leading-snug font-semibold",
  body: "text-base leading-relaxed",
  "body-sm": "text-sm leading-relaxed",
  caption: "text-xs leading-normal text-muted-foreground",
  label: "text-base font-semibold",
} as const;

export type TypographyVariant = keyof typeof variantClasses;

const defaultTags: Record<TypographyVariant, "p" | "h1" | "h2" | "h3" | "span"> = {
  "display-lg": "p",
  h1: "h1",
  h2: "h2",
  h3: "h3",
  body: "p",
  "body-sm": "p",
  caption: "span",
  label: "span",
};

function Typography({
  variant = "body",
  as,
  className,
  ...props
}: React.HTMLAttributes<HTMLElement> & {
  variant?: TypographyVariant;
  as?: "p" | "h1" | "h2" | "h3" | "span" | "div" | "label";
}) {
  const Tag = (as ?? defaultTags[variant]) as "p";
  return <Tag className={cn(variantClasses[variant], className)} {...props} />;
}

export { Typography };
