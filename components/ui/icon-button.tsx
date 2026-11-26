import type { LucideIcon } from "lucide-react";
import { cx } from "@/lib/cx";
import { disabledLook, focusRing } from "./styles";

type IconButtonProps = Omit<React.ComponentProps<"button">, "children"> & {
  icon: LucideIcon;
  /** Read by screen readers; there is no visible text. */
  label: string;
  /** For toggles (e.g. favorite): sets `aria-pressed` and fills the button mint. */
  pressed?: boolean;
  /** Outlined square (default) or bare icon, as in the header's bell. */
  bordered?: boolean;
  /** Icon size: md (20 px) for toolbars, lg (28 px) for the header. */
  size?: "md" | "lg";
};

export function IconButton({
  icon: Icon,
  label,
  pressed,
  bordered = true,
  size = "md",
  className,
  type = "button",
  ...props
}: IconButtonProps) {
  return (
    <button
      type={type}
      aria-label={label}
      aria-pressed={pressed}
      className={cx(
        "inline-flex size-11 shrink-0 items-center justify-center rounded-control text-ink transition",
        "not-disabled:hover:bg-sand not-disabled:active:translate-y-px aria-pressed:bg-mint",
        bordered && "border border-line bg-cream",
        focusRing,
        disabledLook,
        className,
      )}
      {...props}
    >
      <Icon
        aria-hidden
        className={size === "lg" ? "size-7" : "size-5"}
        strokeWidth={size === "lg" ? 1.5 : 1.75}
        fill={pressed ? "currentColor" : "none"}
      />
    </button>
  );
}
