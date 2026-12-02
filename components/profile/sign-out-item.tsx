"use client";

import { useClerk } from "@clerk/nextjs";
import { LogOut } from "lucide-react";
import { NavItem } from "@/components/ui/nav-item";

/** "Sign Out" in the profile menu: Clerk ends the session, then sign-in. */
export function SignOutItem({ className }: { className?: string }) {
  const { signOut } = useClerk();
  return (
    <NavItem
      size="lg"
      icon={LogOut}
      label="Sign Out"
      onClick={() => void signOut({ redirectUrl: "/sign-in" })}
      className={className}
    />
  );
}
