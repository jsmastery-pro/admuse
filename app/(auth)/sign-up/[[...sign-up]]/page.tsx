import type { Metadata } from "next";
import { Suspense } from "react";
import { SignUp } from "@clerk/nextjs";
import { authFormAppearance } from "@/components/auth/appearance";
import { AuthShell } from "@/components/auth/auth-shell";
import { authPhotos } from "@/components/auth/photos";

export const metadata: Metadata = { title: "Sign up · AdMuse" };

/** `/sign-up` and its steps (`/sign-up/verify-email-address`…): Clerk's form in our frame. */
export default function SignUpPage() {
  return (
    <AuthShell
      photoSide="left"
      photo={authPhotos.signUp}
      caption="Turn products into stunning ads"
      tag="Sign up"
      title={
        <>
          Create your <br />
          AdMuse account
        </>
      }
      subtitle="Start creating polished product ads in minutes."
    >
      {/* Clerk reads the URL for its steps, so it needs a Suspense boundary (Cache Components). */}
      <Suspense>
        <SignUp appearance={authFormAppearance} />
      </Suspense>
    </AuthShell>
  );
}
