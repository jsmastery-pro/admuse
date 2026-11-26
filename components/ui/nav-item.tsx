import Link from "next/link";
import type { LucideIcon } from "lucide-react";
import { cx } from "@/lib/cx";
import { disabledLook, focusRing } from "./styles";

type NavItemProps = {
  icon: LucideIcon;
  label: string;
  /** A link when set; otherwise a button (e.g. Sign out). */
  href?: string;
  /** The current page: yellow fill and `aria-current="page"`. */
  active?: boolean;
  disabled?: boolean;
  className?: string;
};

/** One row in a vertical menu (profile, settings). */
export function NavItem({ icon: Icon, label, href, active, disabled, className }: NavItemProps) {
  const classes = cx(
    "flex h-8 w-full items-center gap-3 rounded-full border px-4 text-sm font-medium text-ink transition",
    active ? "border-yellow bg-yellow" : "border-line not-disabled:hover:bg-sand",
    focusRing,
    disabledLook,
    className,
  );
  const content = (
    <>
      <Icon aria-hidden className="size-5" strokeWidth={1.75} />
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
    <button type="button" disabled={disabled} className={classes}>
      {content}
    </button>
  );
}
