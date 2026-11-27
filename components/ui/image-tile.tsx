import Image from "next/image";
import { cx } from "@/lib/cx";

type ImageTileProps = {
  src: string;
  alt: string;
  /** Hint for the browser's image choice, e.g. "(min-width: 768px) 400px, 100vw". */
  sizes: string;
  radius?: "tile" | "media";
  priority?: boolean;
  /**
   * Skip Next's optimizer, e.g. for a local `blob:` preview of an upload. Always skipped
   * for Cloudinary: it already resizes and picks the format, and `/_next/image` must not
   * cache private photos.
   */
  unoptimized?: boolean;
  /** Size and aspect ratio, e.g. "aspect-4/5 w-full". */
  className?: string;
};

/** A photo cropped to fill a rounded frame. */
export function ImageTile({ src, alt, sizes, radius = "tile", priority, unoptimized, className }: ImageTileProps) {
  return (
    <div
      className={cx(
        "relative overflow-hidden bg-sand",
        radius === "tile" ? "rounded-tile" : "rounded-media",
        className,
      )}
    >
      <Image
        src={src}
        alt={alt}
        fill
        sizes={sizes}
        priority={priority}
        unoptimized={unoptimized || src.startsWith("https://res.cloudinary.com/")}
        className="object-cover"
      />
    </div>
  );
}
