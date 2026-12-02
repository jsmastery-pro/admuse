import Link from "next/link";
import { ArrowRight, Bell, Box, MessageCircle, Tag, Zap } from "lucide-react";
import { cx } from "@/lib/cx";
import { Logo } from "./logo";
import { focusRing } from "./styles";

const LINKS = [
  { key: "studio", href: "/", label: "Chat Studio", icon: MessageCircle },
  { key: "pricing", href: "/pricing", label: "Pricing", icon: Zap },
] as const;
// Profile is reached from the account menu, as the profile design draws it (plan 13).

/** For signed-out visitors (sign-in, sign-up): the two places they can go, as drawn. */
const PUBLIC_LINKS = [
  { key: "studio", href: "/", label: "Studio", icon: Box },
  { key: "pricing", href: "/pricing", label: "Pricing", icon: Tag },
] as const;

export type HeaderSection = (typeof LINKS)[number]["key"];

type AppHeaderProps = {
  /** `app` for signed-in screens; `public` for sign-in and sign-up. */
  variant?: "app" | "public";
  /** Which link is the current page; none on profile pages. */
  active?: HeaderSection;
  /** Right side: the usage pill and, below 1280 px, the account menu. */
  actions?: React.ReactNode;
  className?: string;
};

/**
 * The top bar. From 1280 px: logo, links, actions in one row.
 * Narrower: logo and actions on top, links in a row underneath.
 */
export function AppHeader({ variant = "app", active, actions, className }: AppHeaderProps) {
  const links = variant === "public" ? PUBLIC_LINKS : LINKS;
  return (
    <header
      className={cx(
        "flex flex-wrap items-center justify-between gap-x-3 gap-y-3 rounded-panel border border-line px-3 py-3 md:px-6 xl:gap-x-8",
        "xl:h-18 xl:flex-nowrap xl:px-8 xl:py-0",
        className,
      )}
    >
      <Link href="/" className={cx("rounded-control", focusRing)} aria-label="AdMuse home">
        <Logo />
      </Link>

      <nav aria-label="Main" className="order-last w-full xl:order-none xl:w-auto">
        <ul className="flex items-center justify-between gap-2 md:justify-start md:gap-12 xl:gap-16">
          {links.map(({ key, href, label, icon: Icon }) => {
            const isActive = active === key;
            return (
              <li key={key}>
                <Link
                  href={href}
                  aria-current={isActive ? "page" : undefined}
                  className={cx(
                    "flex items-center gap-1.5 whitespace-nowrap rounded-full py-1 font-display text-xs font-medium uppercase tracking-label transition sm:gap-2 sm:text-sm md:gap-4 md:text-nav",
                    isActive
                      ? "bg-mint px-3 sm:px-4 md:h-11 md:px-6"
                      : "decoration-teal decoration-2 underline-offset-8 hover:underline",
                    focusRing,
                  )}
                >
                  {/* The active link trades its icon for an arrow, as in the studio design. */}
                  {!isActive && <Icon aria-hidden className="size-4 sm:size-5 md:size-6" strokeWidth={1.5} />}
                  {label}
                  {isActive && <ArrowRight aria-hidden className="size-4 sm:size-5 md:size-6" strokeWidth={1.5} />}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>

      {actions && <div className="flex items-center gap-2 md:gap-8">{actions}</div>}
      {variant === "public" && <DecorativeBell />}
    </header>
  );
}

/**
 * The bell drawn on sign-in, sign-up (plan 04) and profile (plan 13). There are no
 * notifications in v1, so it's an icon, not a button: hidden from screen readers and
 * promising no action.
 */
export function DecorativeBell() {
  return (
    <Bell aria-hidden className="size-6 shrink-0 text-ink md:size-7" strokeWidth={1.75} />
  );
}
