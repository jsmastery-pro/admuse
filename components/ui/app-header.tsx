import Link from "next/link";
import { MessageCircle, UserRound, Zap } from "lucide-react";
import { cx } from "@/lib/cx";
import { Logo } from "./logo";
import { focusRing } from "./styles";

const LINKS = [
  { key: "studio", href: "/", label: "Chat Studio", icon: MessageCircle },
  { key: "pricing", href: "/pricing", label: "Pricing", icon: Zap },
  { key: "profile", href: "/profile", label: "Profile", icon: UserRound },
] as const;

export type HeaderSection = (typeof LINKS)[number]["key"];

type AppHeaderProps = {
  /** Which link is the current page. */
  active?: HeaderSection;
  /** Right side: notifications, the user menu (later Clerk's <UserButton />). */
  actions?: React.ReactNode;
  className?: string;
};

/**
 * The top bar. Desktop: logo, links, actions in one row.
 * Phone: logo and actions on top, links in a row underneath.
 */
export function AppHeader({ active, actions, className }: AppHeaderProps) {
  return (
    <header
      className={cx(
        "flex flex-wrap items-center justify-between gap-x-8 gap-y-3 rounded-panel border border-line px-4 py-3",
        "md:h-18 md:flex-nowrap md:px-8 md:py-0",
        className,
      )}
    >
      <Link href="/" className={cx("rounded-control", focusRing)} aria-label="AdMuse home">
        <Logo />
      </Link>

      <nav aria-label="Main" className="order-last w-full md:order-none md:w-auto">
        <ul className="flex justify-between gap-2 md:gap-16">
          {LINKS.map(({ key, href, label, icon: Icon }) => (
            <li key={key}>
              <Link
                href={href}
                aria-current={active === key ? "page" : undefined}
                data-active={active === key || undefined}
                className={cx(
                  "flex items-center gap-1.5 whitespace-nowrap rounded-control py-1 font-display text-xs font-medium uppercase tracking-label sm:gap-2 sm:text-sm md:gap-4 md:text-nav",
                  "decoration-teal decoration-2 underline-offset-8 hover:underline data-active:underline",
                  focusRing,
                )}
              >
                <Icon aria-hidden className="size-4 sm:size-5 md:size-6" strokeWidth={1.5} />
                {label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>

      {actions && <div className="flex items-center gap-4 md:gap-8">{actions}</div>}
    </header>
  );
}
