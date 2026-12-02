import Link from "next/link";
import type { LucideIcon } from "lucide-react";
import { cx } from "@/lib/cx";
import { disabledLook, focusRing } from "./styles";

const SIZES = {
  md: "h-8 w-full gap-3 px-4 text-sm",
  /** 48 px rows: the profile menu (plan 13). Below 1024 px the menu is one row, so items size to their label. */
  lg: "h-12 w-auto shrink-0 gap-4 px-6 text-md lg:w-full",
} as const;

type NavItemProps = {
  icon: LucideIcon;
  label: string;
  /** A link when set; otherwise a button (e.g. Sign out). */
  href?: string;
  /** For the button form. */
  onClick?: () => void;
  /** The current page: yellow fill and `aria-current="page"`. */
  active?: boolean;
  disabled?: boolean;
  size?: keyof typeof SIZES;
  className?: string;
};

/** One row in a vertical menu (profile, settings). */
export function NavItem({ icon: Icon, label, href, onClick, active, disabled, size = "md", className }: NavItemProps) {
  const classes = cx(
    "flex items-center whitespace-nowrap rounded-full border font-medium text-ink transition",
    SIZES[size],
    active ? "border-yellow bg-yellow" : "border-line not-disabled:hover:bg-sand",
    focusRing,
    disabledLook,
    className,
  );
  const content = (
    <>
      <Icon aria-hidden className="size-5 shrink-0" strokeWidth={1.75} />
      {label}
    </>
  );

  if (href && !disabled) {
    return (
      <Link href={href} aria-current={active ? "page" : undefined} className={classes}>
        {content}
      </Link>
    );
  }
  return (
    <button type="button" disabled={disabled} onClick={onClick} className={classes}>
      {content}
    </button>
  );
}
