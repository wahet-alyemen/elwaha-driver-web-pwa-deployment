import * as React from "react";

import { cn } from "@/lib/utils";

// Central text primitive: every text node in screens goes through this.
// Cairo/Arabic handling comes from the font stack + dir attribute —
// never branch fonts by locale. Scale is one step up from stock for
// Arabic letterforms; body text floors at 15px for sun legibility.
const variantClasses = {
  "display-lg": "text-[2rem] leading-[1.4] font-bold",
  h1: "text-2xl leading-snug font-bold", // 24
  h2: "text-xl leading-snug font-semibold", // 20
  h3: "text-lg leading-snug font-semibold", // 18
  body: "text-[1.0625rem] leading-relaxed", // 17
  "body-sm": "text-[0.9375rem] leading-relaxed", // 15
  caption: "text-sm leading-normal text-muted-foreground", // 14
  label: "text-[0.9375rem] font-semibold", // 15 semibold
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
