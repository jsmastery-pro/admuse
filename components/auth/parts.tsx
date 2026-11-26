"use client";

import { Suspense } from "react";
import Image from "next/image";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Button } from "@/components/ui/button";
import { focusRing } from "@/components/ui/styles";
import { cx } from "@/lib/cx";

/**
 * Small pieces shared by the sign-in and sign-up forms (plan 04).
 * `face` is each page's typeface for its secondary text: the sign-in design draws
 * it in the display face, the sign-up design in Inter.
 */
export type Face = "display" | "sans";
export const faceClass = (face: Face) => (face === "display" ? "font-display" : "font-sans");

/** "OR" between two hairlines. */
export function OrDivider({ face }: { face: Face }) {
  return (
    <div className="mt-6 flex items-center gap-4" role="separator" aria-label="or">
      <span aria-hidden className="h-px flex-1 bg-line-soft" />
      <span aria-hidden className={cx("text-md uppercase text-ink-muted", faceClass(face))}>
        Or
      </span>
      <span aria-hidden className="h-px flex-1 bg-line-soft" />
    </div>
  );
}

/** "Continue with Google": Google's own mark (its colors live in the SVG file, not in our tokens). */
export function GoogleButton({ face, onClick, disabled }: { face: Face; onClick: () => void; disabled: boolean }) {
  return (
    <Button variant="secondary" size="xl" className="mt-6 w-full gap-4" onClick={onClick} disabled={disabled}>
      <Image src="/brands/google.svg" alt="" width={28} height={28} />
      <span className={cx("text-lg font-medium", faceClass(face))}>Continue with Google</span>
    </Button>
  );
}

/** A message that belongs to no single field: Clerk's global errors, ours, or a status. */
export function FormMessage({ tone, children }: { tone: "error" | "status"; children: React.ReactNode }) {
  return (
    <p
      role={tone === "error" ? "alert" : "status"}
      className={cx("mt-4 px-2 text-sm", tone === "error" ? "text-danger" : "text-ink-muted")}
    >
      {children}
    </p>
  );
}

/** An underlined text action inside a form ("Forgot password?", "Resend code"). */
export function TextAction({
  face,
  onClick,
  disabled,
  children,
}: {
  face: Face;
  onClick: () => void;
  disabled?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={cx(
        "rounded-check text-md text-ink underline underline-offset-4 hover:text-ink-muted disabled:cursor-not-allowed disabled:opacity-50",
        faceClass(face),
        focusRing,
      )}
    >
      {children}
    </button>
  );
}

const pill = "inline-flex h-10 items-center whitespace-nowrap rounded-full bg-mint px-5 text-lg text-ink transition hover:bg-teal";

/** The other page's link, keeping `redirect_url` so the visitor still returns where they meant to go. */
function SwitchLink({ href, label, face }: { href: string; label: string; face: Face }) {
  const params = useSearchParams();
  const redirect = params.get("redirect_url");
  const to = redirect ? `${href}?redirect_url=${encodeURIComponent(redirect)}` : href;
  return (
    <Link href={to} className={cx(pill, faceClass(face), focusRing)}>
      {label}
    </Link>
  );
}

/** "New to AdMuse? Sign up" / "Already have an account? Sign in". */
export function AuthFooter({ text, href, label, face }: { text: string; href: string; label: string; face: Face }) {
  return (
    <p className={cx("mt-6 flex flex-wrap items-center justify-center gap-3 text-lg text-ink-muted", faceClass(face))}>
      {text}
      {/* Reading the URL needs a Suspense boundary (Cache Components); the fallback is the same link without the query. */}
      <Suspense
        fallback={
          <Link href={href} className={cx(pill, faceClass(face), focusRing)}>
            {label}
          </Link>
        }
      >
        <SwitchLink href={href} label={label} face={face} />
      </Suspense>
    </p>
  );
}
