import Image from "next/image";
import { ClerkLoading } from "@clerk/nextjs";
import { CornerFrame } from "@/components/ui/corner-frame";
import { Tag } from "@/components/ui/tag";
import type { AuthPhoto } from "./photos";

type AuthShellProps = {
  /** Which side the photo sits on from 1024 px. Below that it's hidden. */
  photoSide: "left" | "right";
  photo: AuthPhoto;
  /** The glass card on the photo. */
  caption: string;
  tag: string;
  title: React.ReactNode;
  subtitle: string;
  /** Clerk's <SignIn /> or <SignUp />. */
  children: React.ReactNode;
};

/**
 * The sign-in and sign-up layout: one bracketed frame around a photo column and a
 * form column, with a second frame around the left column, as drawn. Our page owns
 * the tag, headline and subtitle; Clerk's component owns the form.
 */
export function AuthShell({ photoSide, photo, caption, tag, title, subtitle, children }: AuthShellProps) {
  const photoColumn = (
    <div className="hidden p-3 lg:block">
      <div className="relative aspect-4/5 h-full w-full overflow-hidden rounded-media bg-mint-soft">
        <Image src={photo.src} alt={photo.alt} fill sizes="50vw" loading="eager" className="object-cover" />
        <p className="absolute right-7 top-7 max-w-52 rounded-panel border border-cream/60 bg-mint-soft/70 px-7 py-6 font-display text-lead font-medium text-ink backdrop-blur-glow">
          {caption}
          <span aria-hidden className="mt-4 block h-1 w-20 rounded-full bg-teal" />
        </p>
      </div>
    </div>
  );

  const formColumn = (
    <div className="relative flex flex-1 flex-col justify-center overflow-hidden px-3 py-10 sm:px-8 lg:px-12 lg:py-8">
      {/* Decoration from the design: a thin circle and a hairline behind the headline. */}
      <span aria-hidden className="pointer-events-none absolute -left-6 top-8 size-140 rounded-full border border-line-soft" />
      <span aria-hidden className="pointer-events-none absolute right-1/4 top-16 h-px w-40 -rotate-45 bg-line-soft" />

      <div className="relative w-full max-w-140">
        <Tag tone="mint">{tag}</Tag>
        <h1 className="mt-6 font-display text-h1 font-bold tracking-display md:text-display">{title}</h1>
        <p className="mt-3 font-display text-lead font-medium text-ink-muted">{subtitle}</p>
        <div className="mt-8">
          <ClerkLoading>
            <p role="status" className="text-sm text-ink-muted">
              Loading…
            </p>
          </ClerkLoading>
          {children}
        </div>
      </div>
    </div>
  );

  const [left, right] = photoSide === "left" ? [photoColumn, formColumn] : [formColumn, photoColumn];

  return (
    <main className="flex flex-1 flex-col xl:mt-12">
      <CornerFrame size="lg" className="grid gap-5 p-3 lg:grid-cols-2">
        {/* The left column gets its own brackets, so the divider between the columns is marked too. */}
        <CornerFrame size="lg" className={photoSide === "left" ? "hidden lg:block" : "flex flex-col"}>
          {left}
        </CornerFrame>
        {right}
      </CornerFrame>
    </main>
  );
}
