import Image from "next/image";
import Link from "next/link";
import { Link2, Lock, Mail, type LucideIcon } from "lucide-react";
import { buttonStyles } from "@/components/ui/button";
import { requireUserId } from "@/lib/auth";
import { getProfileUser } from "@/lib/clerk/profile";
import { panel } from "./panel";

/** Provider names as people know them; Google gets its own mark (as on sign-in, plan 04). */
const PROVIDER_NAMES: Record<string, string> = { google: "Google", github: "GitHub", apple: "Apple" };

/**
 * Email, password and connected accounts (plan 13), read from Clerk. Changes happen on
 * Clerk's own screens under /profile/settings; we never store any of it.
 */
export async function AccountPanel() {
  await requireUserId();
  const user = await getProfileUser();
  if (!user) return null;
  return (
    <section aria-labelledby="account-title" className={`${panel} divide-y divide-line-soft px-5 md:px-8`}>
      <Row icon={Mail} label="Email">
        <span className="truncate">{user.email ?? "None"}</span>
      </Row>
      <Row
        icon={Lock}
        label="Password"
        action={
          <Link href="/profile/settings/security" className={buttonStyles("secondary", undefined, "field")}>
            {user.passwordEnabled ? "Change" : "Set"}
          </Link>
        }
      >
        {user.passwordEnabled ? (
          <span aria-label="Set" className="text-lg tracking-label">
            ••••••••
          </span>
        ) : (
          "Not set"
        )}
      </Row>
      <Row
        icon={Link2}
        label="Connected accounts"
        action={
          user.connected.length === 0 && (
            <Link href="/profile/settings" className={buttonStyles("secondary", undefined, "field")}>
              Connect
            </Link>
          )
        }
      >
        {user.connected.length === 0 ? (
          "None"
        ) : (
          <span className="flex flex-wrap gap-2">
            {user.connected.map(({ provider, email }) => (
              <span
                key={`${provider}:${email}`}
                title={email}
                className="inline-flex h-10 items-center gap-3 rounded-full border border-line-soft px-4 text-md"
              >
                {provider === "google" && <Image src="/brands/google.svg" alt="" width={20} height={20} />}
                {PROVIDER_NAMES[provider] ?? provider}
              </span>
            ))}
          </span>
        )}
      </Row>
    </section>
  );
}

function Row({
  icon: Icon,
  label,
  action,
  children,
}: {
  icon: LucideIcon;
  label: string;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 py-4 sm:grid-cols-[13rem_minmax(0,1fr)_auto] md:grid-cols-[16rem_minmax(0,1fr)_auto]">
      <p className="col-span-2 flex items-center gap-4 text-md font-medium sm:col-span-1">
        <Icon aria-hidden className="size-5 shrink-0" strokeWidth={1.5} />
        {label}
      </p>
      <div className="min-w-0 text-md">{children}</div>
      <div className="justify-self-end">{action}</div>
    </div>
  );
}
