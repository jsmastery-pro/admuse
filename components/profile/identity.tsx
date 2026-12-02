import Image from "next/image";
import Link from "next/link";
import { CalendarDays, Pencil } from "lucide-react";
import { buttonStyles } from "@/components/ui/button";
import { focusRing } from "@/components/ui/styles";
import { requireUserId } from "@/lib/auth";
import { getProfileUser } from "@/lib/clerk/profile";
import { formatMonth } from "@/lib/plan-dates";
import { statHeading } from "./panel";

/** Photo, name, email and join month, from Clerk (plan 13). Edits happen on Clerk's screens. */
export async function Identity() {
  await requireUserId();
  const user = await getProfileUser();
  if (!user) return null;
  return (
    <section aria-label="Your details" className="flex flex-wrap items-center gap-x-6 gap-y-5">
      <div className="relative size-24 shrink-0 md:size-31">
        <Image
          src={user.imageUrl}
          alt=""
          fill
          sizes="124px"
          className="rounded-media border border-line object-cover"
        />
        <Link
          href="/profile/settings"
          aria-label="Change your photo"
          className={`absolute -bottom-2 -right-2 grid size-10 place-items-center rounded-full border border-line bg-cream transition hover:bg-sand ${focusRing}`}
        >
          <Pencil aria-hidden className="size-4" strokeWidth={2} />
        </Link>
      </div>

      <div className="min-w-0 flex-1">
        <h2 className={`truncate ${statHeading}`}>{user.name}</h2>
        {user.email && <p className="mt-1 truncate text-md">{user.email}</p>}
        <p className="mt-3 flex items-center gap-3 text-sm">
          <CalendarDays aria-hidden className="size-5 shrink-0" strokeWidth={1.5} />
          Member since {formatMonth(user.createdAt)}
        </p>
      </div>

      <Link href="/profile/settings" className={buttonStyles("secondary", "w-full sm:w-auto", "lg")}>
        <Pencil aria-hidden className="size-5" strokeWidth={1.75} />
        Edit Profile
      </Link>
    </section>
  );
}

export function IdentitySkeleton() {
  return (
    <div aria-hidden className="flex items-center gap-6">
      <span className="size-24 shrink-0 rounded-media bg-sand md:size-31" />
      <span className="flex flex-1 flex-col gap-3">
        <span className="h-8 w-56 rounded-full bg-sand" />
        <span className="h-5 w-44 rounded-full bg-sand" />
      </span>
    </div>
  );
}
