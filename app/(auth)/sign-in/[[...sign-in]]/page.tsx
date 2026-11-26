import type { Metadata } from "next";
import { Suspense } from "react";
import { SignIn } from "@clerk/nextjs";
import { authFormAppearance } from "@/components/auth/appearance";
import { AuthShell } from "@/components/auth/auth-shell";
import { authPhotos } from "@/components/auth/photos";

export const metadata: Metadata = { title: "Sign in · AdMuse" };

/** `/sign-in` and its steps (`/sign-in/factor-one`…): Clerk's form in our frame. */
export default function SignInPage() {
  return (
    <AuthShell
      photoSide="right"
      photo={authPhotos.signIn}
      caption="Turn your products into stunning ads with AI"
      tag="Sign in"
      title={
        <>
          Continue <br />
          with AdMuse
        </>
      }
      subtitle="Sign in to create, edit, and generate product ads with AI."
    >
      {/* Clerk reads the URL for its steps, so it needs a Suspense boundary (Cache Components). */}
      <Suspense>
        <SignIn appearance={authFormAppearance} />
      </Suspense>
    </AuthShell>
  );
}
