"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth, useSignUp } from "@clerk/nextjs";
import { KeyRound, Mail, UserRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { PasswordInput } from "@/components/ui/password-input";
import { checkEmail, checkFullName, splitFullName } from "@/lib/validation";
import { AuthHeading } from "./auth-shell";
import { finishTo, returnPath } from "./navigate";
import { AuthFooter, FormMessage, GoogleButton, OrDivider, TextAction } from "./parts";
import { rememberSession } from "./forget-on-close";

const FACE = "sans" as const;

// Terms and Privacy pages don't exist yet; their URLs come from .env (plan 04).
const TERMS_URL = process.env.NEXT_PUBLIC_TERMS_URL;
const PRIVACY_URL = process.env.NEXT_PUBLIC_PRIVACY_URL;

/** A link when the URL is set; underlined text otherwise, so nothing points at a missing page. */
function LegalLink({ href, children }: { href?: string; children: string }) {
  const look = "text-ink underline underline-offset-4";
  return href ? (
    <a href={href} target="_blank" rel="noreferrer" className={look}>
      {children}
    </a>
  ) : (
    <span className={look}>{children}</span>
  );
}

type LocalErrors = Partial<Record<"fullName" | "email" | "password" | "confirm" | "terms" | "code", string>>;

/**
 * Sign-up, as drawn: Full name, Email, Password, Confirm password, Terms, Create account,
 * then Google. Clerk's `useSignUp` does the work; this component only gathers input.
 * After the form, Clerk emails a code (the step the design doesn't draw).
 */
export function SignUpForm() {
  const { signUp, errors, fetchStatus } = useSignUp();
  const { isLoaded } = useAuth();
  const router = useRouter();
  const [step, setStep] = useState<"form" | "code">("form");
  const [email, setEmail] = useState("");
  const [local, setLocal] = useState<LocalErrors>({});
  const [notice, setNotice] = useState<string | null>(null);
  const formRef = useRef<HTMLFormElement>(null);

  const busy = !isLoaded || fetchStatus === "fetching";
  const clerkError = errors.global?.[0]?.message ?? errors.fields.captcha?.message ?? errors.fields.legalAccepted?.message;
  const finish = () => signUp.finalize({ navigate: finishTo(router.push) });

  async function createAccount(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const fullName = String(data.get("fullName") ?? "");
    const emailAddress = String(data.get("email") ?? "").trim();
    const password = String(data.get("password") ?? "");
    const confirm = String(data.get("confirm") ?? "");

    const found: LocalErrors = {
      fullName: checkFullName(fullName) ?? undefined,
      email: checkEmail(emailAddress) ?? undefined,
      password: password ? undefined : "Choose a password.",
      confirm: confirm === password ? undefined : "Passwords don't match.",
      terms: data.get("terms") ? undefined : "Agree to the Terms of Service and Privacy Policy to continue.",
    };
    setLocal(found);
    if (Object.values(found).some(Boolean)) return;

    rememberSession(true);
    const { firstName, lastName } = splitFullName(fullName);
    const { error } = await signUp.password({
      emailAddress,
      password,
      firstName,
      lastName: lastName || undefined,
      legalAccepted: true,
    });
    if (error) return;

    const sent = await signUp.verifications.sendEmailCode();
    if (sent.error) return;
    setEmail(emailAddress);
    setNotice(null);
    setStep("code");
  }

  async function verify(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const code = String(new FormData(event.currentTarget).get("code") ?? "").trim();
    if (!/^\d{6}$/.test(code)) return setLocal({ code: "Enter the 6-digit code." });
    setLocal({});
    const { error } = await signUp.verifications.verifyEmailCode({ code });
    if (error) return;
    if (signUp.status === "complete") await finish();
    else setNotice("Clerk needs more details to finish this sign-up. Start over and try again.");
  }

  async function resend() {
    const { error } = await signUp.verifications.sendEmailCode();
    if (!error) setNotice(`We sent a new code to ${email}.`);
  }

  function startOver() {
    signUp.reset();
    setLocal({});
    setNotice(null);
    setStep("form");
  }

  async function google() {
    // Google sign-up needs the same consent as the email form.
    if (!new FormData(formRef.current ?? undefined).get("terms")) {
      setLocal({ terms: "Agree to the Terms of Service and Privacy Policy to continue." });
      return;
    }
    setLocal({});
    rememberSession(true);
    await signUp.sso({
      strategy: "oauth_google",
      redirectUrl: returnPath(),
      redirectCallbackUrl: "/sign-up/sso-callback",
      legalAccepted: true,
    });
  }

  if (step === "code") {
    return (
      <>
        <AuthHeading tag="Sign up" weight="bold" title="Check your email" subtitle={`We sent a 6-digit code to ${email}.`} />
        <form onSubmit={verify} noValidate className="mt-7 flex flex-col">
          <Input
            name="code"
            label="Verification code"
            icon={KeyRound}
            size="field"
            placeholder="6-digit code"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
            autoFocus
            error={local.code ?? errors.fields.code?.message}
          />
          {(clerkError || notice) && <FormMessage tone={clerkError ? "error" : "status"}>{clerkError ?? notice}</FormMessage>}
          <Button type="submit" variant="primary" size="xl" className="mt-7 w-full" pending={busy} pendingText="Verifying…">
            Verify email
          </Button>
          <div className="mt-6 flex justify-center gap-8">
            <TextAction face={FACE} onClick={resend} disabled={busy}>
              Resend code
            </TextAction>
            <TextAction face={FACE} onClick={startOver} disabled={busy}>
              Start over
            </TextAction>
          </div>
        </form>
      </>
    );
  }

  return (
    <>
      <AuthHeading
        tag="Sign up"
        weight="bold"
        title={
          <>
            Create your <br />
            AdMuse account
          </>
        }
        subtitle="Start creating polished product ads in minutes."
      />
      <form ref={formRef} onSubmit={createAccount} noValidate className="mt-7 flex flex-col">
        <div className="flex flex-col gap-4">
          <Input
            name="fullName"
            label="Full name"
            icon={UserRound}
            size="field"
            placeholder="Full name"
            autoComplete="name"
            error={local.fullName ?? errors.fields.firstName?.message ?? errors.fields.lastName?.message}
          />
          <Input
            name="email"
            type="email"
            label="Email address"
            icon={Mail}
            size="field"
            placeholder="Email address"
            autoComplete="email"
            error={local.email ?? errors.fields.emailAddress?.message}
          />
          <PasswordInput
            name="password"
            label="Password"
            size="field"
            placeholder="Password"
            autoComplete="new-password"
            error={local.password ?? errors.fields.password?.message}
          />
          <PasswordInput
            name="confirm"
            label="Confirm password"
            size="field"
            placeholder="Confirm password"
            autoComplete="new-password"
            error={local.confirm}
          />
        </div>

        <Checkbox
          name="terms"
          size="lg"
          className="mt-5"
          aria-describedby={local.terms ? "terms-error" : undefined}
          label={
            <>
              I agree to the <LegalLink href={TERMS_URL}>Terms of Service</LegalLink> and{" "}
              <LegalLink href={PRIVACY_URL}>Privacy Policy</LegalLink>
            </>
          }
        />
        {local.terms && (
          <p id="terms-error" className="mt-1 px-2 text-xs text-danger">
            {local.terms}
          </p>
        )}

        {/* Clerk's bot protection mounts here in custom flows. */}
        <div id="clerk-captcha" className="mt-4 empty:hidden" />
        {clerkError && <FormMessage tone="error">{clerkError}</FormMessage>}

        <Button type="submit" variant="primary" size="xl" className="mt-7 w-full" pending={isLoaded && fetchStatus === "fetching"} pendingText="Creating account…" disabled={!isLoaded}>
          Create account
        </Button>
        <OrDivider face={FACE} />
        <GoogleButton face={FACE} disabled={busy} onClick={google} />
      </form>
      <AuthFooter face={FACE} text="Already have an account?" href="/sign-in" label="Sign in" />
    </>
  );
}
