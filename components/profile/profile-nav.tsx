import { CreditCard, SlidersHorizontal, UserRound } from "lucide-react";
import { NavItem } from "@/components/ui/nav-item";
import { thinScrollbar } from "@/components/ui/styles";
import { SignOutItem } from "./sign-out-item";

export type ProfileSection = "profile" | "billing" | "settings";

const ITEMS = [
  { key: "profile", href: "/profile", label: "Profile", icon: UserRound },
  { key: "billing", href: "/profile/billing", label: "Plan & Billing", icon: CreditCard },
  { key: "settings", href: "/profile/settings", label: "Account Settings", icon: SlidersHorizontal },
] as const;

/**
 * The profile menu (plan 13). Each page says which item is active, so nothing reads the URL.
 * From 1024 px a column, as drawn; narrower, one row that scrolls sideways inside itself.
 */
export function ProfileNav({ active }: { active: ProfileSection }) {
  return (
    <nav aria-label="Account" className={`relative -mx-1 overflow-x-auto px-1 pb-1 lg:mx-0 lg:overflow-visible lg:px-0 lg:pb-0 ${thinScrollbar}`}>
      <ul className="flex gap-2 lg:flex-col lg:gap-3">
        {ITEMS.map(({ key, href, label, icon }) => (
          <li key={key} className="lg:w-full">
            <NavItem size="lg" href={href} label={label} icon={icon} active={active === key} />
          </li>
        ))}
        <li className="lg:mt-8 lg:w-full">
          <SignOutItem />
        </li>
      </ul>
    </nav>
  );
}
