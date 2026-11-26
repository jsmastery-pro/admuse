import type { Metadata } from "next";
import { AuthShell } from "@/components/auth/auth-shell";
import { authPhotos } from "@/components/auth/photos";
import { SignInForm } from "@/components/auth/sign-in-form";

export const metadata: Metadata = { title: "Sign in · AdMuse" };

/** `/sign-in`: our form on Clerk's `useSignIn`, drawn as the design (plan 04). */
export default function SignInPage() {
  return (
    <AuthShell photoSide="right" photo={authPhotos.signIn} caption="Turn your products into stunning ads with AI" width="narrow">
      <SignInForm />
    </AuthShell>
  );
}
