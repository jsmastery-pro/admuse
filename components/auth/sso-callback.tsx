import { Suspense } from "react";
import { AuthenticateWithRedirectCallback } from "@clerk/nextjs";

/**
 * Where Google sends the visitor back (plan 04). Clerk finishes the sign-in or
 * sign-up, including the switch between them (a Google sign-in for a new account
 * becomes a sign-up), then goes to the redirect URL the form chose.
 */
export function SsoCallback() {
  return (
    <main className="flex flex-1 items-center justify-center py-24">
      <p role="status" className="font-display text-lead font-medium text-ink-muted">
        Signing you in…
      </p>
      {/* It reads the URL, so it needs a Suspense boundary (Cache Components). */}
      <Suspense>
        <AuthenticateWithRedirectCallback signInUrl="/sign-in" signUpUrl="/sign-up" />
      </Suspense>
    </main>
  );
}
