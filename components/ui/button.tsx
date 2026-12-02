import type { LucideIcon } from "lucide-react";
import { cx } from "@/lib/cx";
import { disabledLook, focusRing } from "./styles";

const VARIANTS = {
  /** Ink fill: the strongest neutral action. */
  primary: "border-ink bg-ink text-cream not-disabled:hover:bg-line",
  /** Yellow: the one main action on a screen. */
  action: "border-yellow bg-yellow text-ink not-disabled:hover:brightness-95",
  /** Ink outline: everything else. */
  secondary: "border-ink bg-transparent text-ink not-disabled:hover:bg-sand",
  /** Red: an action that destroys data (Delete account, plan 13). */
  danger: "border-danger bg-danger text-cream not-disabled:hover:brightness-95",
  /** Soft mint, no outline: low-emphasis actions. */
  ghost: "border-mint-soft bg-mint-soft text-ink not-disabled:hover:bg-mint",
} as const;

export type ButtonVariant = keyof typeof VARIANTS;

const LABEL = "h-10 font-display text-sm font-semibold uppercase tracking-label";

const SIZES = {
  md: `${LABEL} px-6`,
  /** Tighter sides, for rows of several pills (the studio's action rows). */
  sm: `${LABEL} px-4`,
  /** 56 px, sentence case in the body face: the sign-in and sign-up pages' buttons (plan 04). */
  xl: "h-14 px-8 font-sans text-lead font-medium",
  /** 48 px, sentence case: the profile page's main buttons, Manage Plan and Edit Profile (plan 13). */
  lg: "h-12 px-7 font-sans text-md font-medium",
  /** 36 px, sentence case: an action at the end of a settings row, like Change (plan 13). */
  field: "h-9 px-5 font-sans text-body font-medium",
} as const;

export type ButtonSize = keyof typeof SIZES;

/** Classes for anything that should look like a button, e.g. a `<Link>`. */
export function buttonStyles(variant: ButtonVariant = "secondary", className?: string, size: ButtonSize = "md") {
  return cx(
    "inline-flex items-center justify-center gap-2 rounded-full border whitespace-nowrap",
    SIZES[size],
    "transition not-disabled:active:translate-y-px",
    focusRing,
    disabledLook,
    VARIANTS[variant],
    className,
  );
}

type ButtonProps = React.ComponentProps<"button"> & {
  variant?: ButtonVariant;
  size?: ButtonSize;
  icon?: LucideIcon;
  /** While true the button is disabled, marked busy, and shows `pendingText`. */
  pending?: boolean;
  pendingText?: string;
};

export function Button({
  variant = "secondary",
  size = "md",
  icon: Icon,
  pending = false,
  pendingText,
  disabled,
  className,
  children,
  type = "button",
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      disabled={disabled || pending}
      aria-busy={pending || undefined}
      className={buttonStyles(variant, className, size)}
      {...props}
    >
      {Icon && <Icon aria-hidden className="size-4" strokeWidth={2} />}
      {pending && pendingText ? pendingText : children}
    </button>
  );
}
