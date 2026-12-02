import Image from "next/image";
import { Logo } from "@/components/ui/logo";
import { requireUserId } from "@/lib/auth";
import { getProfileUser } from "@/lib/clerk/profile";
import { placeholderPortrait } from "./photo";

/**
 * The "ADMUSE CREATIVE PROFILE" card (plan 13): the user's Clerk photo, or the
 * placeholder portrait when they haven't uploaded one.
 */
export async function PortraitCard() {
  await requireUserId();
  const user = await getProfileUser();
  const own = user?.hasImage === true;
  return (
    <div className="relative aspect-4/5 w-full overflow-hidden rounded-media bg-sand">
      <Image
        src={own ? user.imageUrl : placeholderPortrait.src}
        alt={own ? `${user.name}'s profile photo` : placeholderPortrait.alt}
        fill
        sizes="(min-width: 1024px) 24rem, 1px"
        className="object-cover"
      />
      <div aria-hidden className="absolute inset-x-0 bottom-0 h-2/5 bg-linear-to-t from-ink/60 to-transparent" />
      <p className="absolute bottom-5 left-5 font-display text-md font-medium uppercase leading-snug tracking-label text-cream">
        AdMuse
        <br />
        Creative
        <br />
        Profile
      </p>
      <Logo withWordmark={false} tone="cream" className="absolute bottom-5 right-5" />
    </div>
  );
}

export function PortraitCardSkeleton() {
  return <span aria-hidden className="block aspect-4/5 w-full rounded-media bg-sand" />;
}
