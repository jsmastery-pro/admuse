"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth, useSignIn } from "@clerk/nextjs";
import { KeyRound, Mail } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { PasswordInput } from "@/components/ui/password-input";
import { checkEmail } from "@/lib/validation";
import { AuthHeading } from "./auth-shell";
import { rememberSession } from "./forget-on-close";
import { finishTo, returnPath } from "./navigate";
import { AuthFooter, FormMessage, GoogleButton, OrDivider, TextAction, faceClass } from "./parts";

const FACE = "display" as const;

type Step = "form" | "code" | "reset";
type LocalErrors = Partial<Record<"email" | "password" | "code" | "newPassword" | "confirm", string>>;

const codeError = (code: string) => (/^\d{6}$/.test(code) ? undefined : "Enter the 6-digit code.");

/**
 * Sign-in, as drawn: Email and Password on one screen, Remember me, Forgot password?,
 * Sign In, then Google. Clerk's `useSignIn` does the work. Two steps the design
 * doesn't draw reuse the same frame: the new-device email code, and password reset.
 */
export function SignInForm() {
  const { signIn, errors, fetchStatus } = useSignIn();
  const { isLoaded } = useAuth();
  const router = useRouter();
  const [step, setStep] = useState<Step>("form");
  const [email, setEmail] = useState("");
  const [remember, setRemember] = useState(true);
  const [local, setLocal] = useState<LocalErrors>({});
  const [notice, setNotice] = useState<string | null>(null);

  const busy = !isLoaded || fetchStatus === "fetching";
  const pending = isLoaded && fetchStatus === "fetching";
  const clerkError = errors.global?.[0]?.message;
  const finish = () => signIn.finalize({ navigate: finishTo(router.push) });

  /** After a password: done, or a code to confirm this device. Anything else isn't supported yet. */
  async function afterFirstFactor() {
    if (signIn.status === "complete") return finish();
    const needsCode = signIn.status === "needs_client_trust" || signIn.status === "needs_second_factor";
    if (needsCode && signIn.supportedSecondFactors.some((factor) => factor.strategy === "email_code")) {
      const { error } = await signIn.mfa.sendEmailCode();
      if (!error) {
        setNotice(null);
        setStep("code");
      }
      return;
    }
    setNotice("This account needs a sign-in step AdMuse doesn't support yet.");
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const identifier = String(data.get("email") ?? "").trim();
    const password = String(data.get("password") ?? "");
    const found: LocalErrors = {
      email: checkEmail(identifier) ?? undefined,
      password: password ? undefined : "Enter your password.",
    };
    setLocal(found);
    if (found.email || found.password) return;

    setEmail(identifier);
    rememberSession(remember);
    const { error } = await signIn.password({ identifier, password });
    if (!error) await afterFirstFactor();
  }

  async function verifyDevice(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const code = String(new FormData(event.currentTarget).get("code") ?? "").trim();
    const found = codeError(code);
    setLocal({ code: found });
    if (found) return;
    const { error } = await signIn.mfa.verifyEmailCode({ code });
    if (!error && signIn.status === "complete") await finish();
  }

  async function forgotPassword() {
    const input = document.querySelector<HTMLInputElement>("#sign-in-email");
    const identifier = input?.value.trim() ?? "";
    const found = checkEmail(identifier);
    if (found) return setLocal({ email: found === "Enter your email address." ? "Enter your email address first." : found });
    setLocal({});
    setEmail(identifier);
    const created = await signIn.create({ identifier });
    if (created.error) return;
    const { error } = await signIn.resetPasswordEmailCode.sendCode();
    if (!error) {
      setNotice(null);
      setStep("reset");
    }
  }

  async function resetPassword(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const code = String(data.get("code") ?? "").trim();
    const password = String(data.get("newPassword") ?? "");
    const confirm = String(data.get("confirm") ?? "");
    const found: LocalErrors = {
      code: codeError(code),
      newPassword: password ? undefined : "Choose a new password.",
      confirm: confirm === password ? undefined : "Passwords don't match.",
    };
    setLocal(found);
    if (Object.values(found).some(Boolean)) return;

    rememberSession(remember);
    if (signIn.status !== "needs_new_password") {
      const verified = await signIn.resetPasswordEmailCode.verifyCode({ code });
      if (verified.error) return;
    }
    const { error } = await signIn.resetPasswordEmailCode.submitPassword({ password });
    if (!error) await afterFirstFactor();
  }

  async function resend() {
    const { error } =
      step === "reset" ? await signIn.resetPasswordEmailCode.sendCode() : await signIn.mfa.sendEmailCode();
    if (!error) setNotice(`We sent a new code to ${email}.`);
  }

  function startOver() {
    signIn.reset();
    setLocal({});
    setNotice(null);
    setStep("form");
  }

  async function google() {
    rememberSession(remember);
    await signIn.sso({ strategy: "oauth_google", redirectUrl: returnPath(), redirectCallbackUrl: "/sign-in/sso-callback" });
  }

  const message = clerkError ?? notice;
  const messageLine = message && <FormMessage tone={clerkError ? "error" : "status"}>{message}</FormMessage>;
  const codeActions = (
    <div className="mt-6 flex justify-center gap-8">
      <TextAction face={FACE} onClick={resend} disabled={busy}>
        Resend code
      </TextAction>
      <TextAction face={FACE} onClick={startOver} disabled={busy}>
        Start over
      </TextAction>
    </div>
  );
  const codeField = (
    <Input
      name="code"
      label="Verification code"
      icon={KeyRound}
      size="field-xl"
      face={FACE}
      placeholder="6-digit code"
      inputMode="numeric"
      autoComplete="one-time-code"
      maxLength={6}
      autoFocus
      error={local.code ?? errors.fields.code?.message}
    />
  );

  if (step === "code") {
    return (
      <>
        <AuthHeading tag="Sign in" weight="semibold" title="Check your email" subtitle={`We sent a 6-digit code to ${email} to confirm it's you.`} />
        <form onSubmit={verifyDevice} noValidate className="mt-7 flex flex-col">
          {codeField}
          {messageLine}
          <Button type="submit" variant="primary" size="xl" className="mt-7 w-full" pending={pending} pendingText="Verifying…" disabled={!isLoaded}>
            Verify
          </Button>
          {codeActions}
        </form>
      </>
    );
  }

  if (step === "reset") {
    return (
      <>
        <AuthHeading tag="Sign in" weight="semibold" title="Reset your password" subtitle={`We sent a 6-digit code to ${email}.`} />
        <form onSubmit={resetPassword} noValidate className="mt-7 flex flex-col gap-4">
          {codeField}
          <PasswordInput
            name="newPassword"
            label="New password"
            size="field-xl"
            face={FACE}
            placeholder="New password"
            autoComplete="new-password"
            error={local.newPassword ?? errors.fields.password?.message}
          />
          <PasswordInput
            name="confirm"
            label="Confirm password"
            size="field-xl"
            face={FACE}
            placeholder="Confirm password"
            autoComplete="new-password"
            error={local.confirm}
          />
          {messageLine}
          <Button type="submit" variant="primary" size="xl" className="mt-3 w-full" pending={pending} pendingText="Saving…" disabled={!isLoaded}>
            Reset password
          </Button>
          {codeActions}
        </form>
      </>
    );
  }

  return (
    <>
      <AuthHeading
        tag="Sign in"
        weight="semibold"
        title={
          <>
            Continue <br />
            with AdMuse
          </>
        }
        subtitle={
          <>
            Sign in to create, edit, and generate <br className="hidden md:block" />
            product ads with AI.
          </>
        }
      />
      {/* Sign-in draws more air than sign-up: 40 px under the subtitle, 28 and 36 around Remember me. */}
      <form onSubmit={submit} noValidate className="mt-10 flex flex-col">
        <div className="flex flex-col gap-5">
          <Input
            id="sign-in-email"
            name="email"
            type="email"
            label="Email address"
            icon={Mail}
            size="field-xl"
            face={FACE}
            placeholder="Email address"
            autoComplete="email"
            error={local.email ?? errors.fields.identifier?.message}
          />
          <PasswordInput
            name="password"
            label="Password"
            size="field-xl"
            face={FACE}
            placeholder="Password"
            autoComplete="current-password"
            error={local.password ?? errors.fields.password?.message}
          />
        </div>

        <div className="mt-7 flex items-center justify-between gap-4">
          <Checkbox
            size="lg"
            className={faceClass(FACE)}
            label="Remember me"
            checked={remember}
            onChange={(event) => setRemember(event.target.checked)}
          />
          <TextAction face={FACE} onClick={forgotPassword} disabled={busy}>
            Forgot password?
          </TextAction>
        </div>

        {messageLine}

        <Button type="submit" variant="primary" size="xl" className="mt-9 w-full" pending={pending} pendingText="Signing in…" disabled={!isLoaded}>
          Sign In
        </Button>
        <OrDivider face={FACE} />
        <GoogleButton face={FACE} disabled={busy} onClick={google} />
      </form>
      <AuthFooter face={FACE} text="New to AdMuse?" href="/sign-up" label="Sign up" />
    </>
  );
}
