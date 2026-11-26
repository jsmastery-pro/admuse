import type { Metadata } from "next";
import { AuthShell } from "@/components/auth/auth-shell";
import { authPhotos } from "@/components/auth/photos";
import { SignUpForm } from "@/components/auth/sign-up-form";

export const metadata: Metadata = { title: "Sign up · AdMuse" };

/** `/sign-up`: our form on Clerk's `useSignUp`, drawn as the design (plan 04). */
export default function SignUpPage() {
  return (
    <AuthShell photoSide="left" photo={authPhotos.signUp} caption="Turn products into stunning ads" width="wide">
      <SignUpForm />
    </AuthShell>
  );
}
