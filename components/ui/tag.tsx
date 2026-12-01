import type { LucideIcon } from "lucide-react";
import { cx } from "@/lib/cx";

const TONES = {
  mint: "border-mint bg-mint",
  sand: "border-sand bg-sand",
  outline: "border-line bg-transparent",
  soft: "border-line/25 bg-transparent",
} as const;

const SIZES = {
  /** The sign-in and sign-up page tag (plan 04). */
  lg: "h-10 px-5 text-nav",
  md: "h-8 px-4 text-sm",
  sm: "h-8 px-3 text-xs",
} as const;

type TagProps = {
  tone?: keyof typeof TONES;
  size?: keyof typeof SIZES;
  icon?: LucideIcon;
  /** A small teal dot before the label (e.g. "AI enhanced"). */
  dot?: boolean;
  className?: string;
  children: React.ReactNode;
};

/** Classes for anything that should look like a tag, e.g. a `<Link>` (the usage pill, plan 12). */
export function tagStyles(tone: keyof typeof TONES = "outline", size: keyof typeof SIZES = "md", className?: string) {
  return cx(
    "inline-flex items-center gap-2 rounded-full border font-display font-semibold uppercase tracking-label text-ink",
    TONES[tone],
    SIZES[size],
    className,
  );
}

/** A static label: plan, status or kind. Not interactive. */
export function Tag({ tone = "outline", size = "md", icon: Icon, dot, className, children }: TagProps) {
  return (
    <span className={tagStyles(tone, size, className)}>
      {dot && <span aria-hidden className="size-3 rounded-full bg-teal" />}
      {Icon && <Icon aria-hidden className="size-4" strokeWidth={2} />}
      {children}
    </span>
  );
}
