import Image from "next/image";
import { CornerFrame } from "@/components/ui/corner-frame";
import { Tag } from "@/components/ui/tag";
import { cx } from "@/lib/cx";
import type { AuthPhoto } from "./photos";

type AuthShellProps = {
  /** Which side the photo sits on from 1024 px. Below that it's hidden. */
  photoSide: "left" | "right";
  photo: AuthPhoto;
  /** The glass card on the photo. */
  caption: string;
  /** The form column's content width: sign-up 35rem, sign-in 33rem, as drawn. */
  width: "narrow" | "wide";
  /** The heading and the form. */
  children: React.ReactNode;
};

/**
 * The sign-in and sign-up layout: one bracketed frame around a photo column and a
 * form column, with a second frame around the left column, as drawn (plans 03, 04).
 */
export function AuthShell({ photoSide, photo, caption, width, children }: AuthShellProps) {
  // The photo sits 24 px inside the frame top and bottom; 12 px at the sides inside
  // its own brackets (sign-up), flush against the gap when it's on the right (sign-in).
  const photoColumn = (
    <div className={cx("hidden py-6 lg:block lg:flex-1", photoSide === "left" ? "px-3" : "pr-3")}>
      <div className="relative h-full min-h-160 w-full overflow-hidden rounded-media bg-mint-soft">
        <Image src={photo.src} alt={photo.alt} fill sizes="50vw" loading="eager" className="object-cover" />
        <p className="absolute right-8 top-14 max-w-56 rounded-panel border border-cream/60 bg-mint-soft/80 px-7 py-5.5 font-display text-lead font-medium text-ink backdrop-blur-glow">
          {caption}
          <span aria-hidden className="mt-4 block h-1 w-20 rounded-full bg-teal-bright" />
        </p>
      </div>
    </div>
  );

  const formColumn = (
    <div className="relative flex flex-1 flex-col justify-center overflow-hidden px-3 py-10 sm:px-8 lg:px-14 lg:py-7">
      {/* Decoration from the design: a thin circle and a hairline behind the headline. */}
      <span aria-hidden className="pointer-events-none absolute -left-4 top-6 size-132 rounded-full border border-line-soft" />
      <span aria-hidden className="pointer-events-none absolute right-1/4 top-16 h-px w-40 -rotate-45 bg-line-soft" />
      <div className={cx("relative w-full", width === "wide" ? "max-w-140" : "max-w-132")}>{children}</div>
    </div>
  );

  const [left, right] = photoSide === "left" ? [photoColumn, formColumn] : [formColumn, photoColumn];

  return (
    // The design's frame sits about 32 px inside the header's edges.
    <main className="flex flex-1 flex-col lg:mx-8 xl:mt-12">
      <CornerFrame size="lg" className="grid gap-5 lg:grid-cols-2">
        {/* The left column gets its own brackets, so the divider between the columns is marked too. */}
        <CornerFrame size="lg" className={photoSide === "left" ? "hidden lg:flex lg:flex-col" : "flex flex-col"}>
          {left}
        </CornerFrame>
        {right}
      </CornerFrame>
    </main>
  );
}

type AuthHeadingProps = {
  tag: string;
  title: React.ReactNode;
  subtitle: React.ReactNode;
  /** Sign-up draws its headline bold, sign-in semibold. */
  weight: "bold" | "semibold";
};

/** The tag, headline and subtitle above each step's form. */
export function AuthHeading({ tag, title, subtitle, weight }: AuthHeadingProps) {
  return (
    <>
      <Tag tone="mint" size="lg">
        {tag}
      </Tag>
      <h1
        className={cx(
          "mt-5 font-display text-h1 tracking-display md:text-display",
          weight === "bold" ? "font-bold" : "font-semibold",
        )}
      >
        {title}
      </h1>
      <p className="mt-3 font-display text-lead font-medium text-ink-muted">{subtitle}</p>
    </>
  );
}
