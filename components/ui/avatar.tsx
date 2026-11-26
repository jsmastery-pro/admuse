import Image from "next/image";
import { ChevronDown } from "lucide-react";
import { cx } from "@/lib/cx";

type AvatarProps = {
  src: string;
  alt: string;
  /** Show a chevron after the photo, for a menu trigger. */
  withChevron?: boolean;
  className?: string;
};

/**
 * A round profile photo. Presentational: wrap it in a button or link to make it
 * interactive; it then shows a teal ring on hover and focus via `group`.
 */
export function Avatar({ src, alt, withChevron, className }: AvatarProps) {
  return (
    <span className={cx("inline-flex items-center gap-2", className)}>
      <span className="relative size-10 overflow-hidden md:size-12 rounded-full border border-line ring-teal ring-offset-2 ring-offset-cream transition group-hover:ring-2 group-focus-visible:ring-2">
        <Image src={src} alt={alt} fill sizes="48px" className="object-cover" />
      </span>
      {withChevron && <ChevronDown aria-hidden className="size-5" strokeWidth={2} />}
    </span>
  );
}
