/**
 * How Clerk's components look and read, in one place (plan 03).
 *
 * - `providerAppearance` goes on <ClerkProvider>: variables that point at our tokens,
 *   so every Clerk surface (including the profile modal) uses our colors and fonts.
 * - `authFormAppearance` and the two menu appearances go on each component. Their
 *   `elements` classes stay on that component; on the provider they would leak into
 *   the profile modal (AGENTS.md, Clerk theming).
 *
 * Classes beat Clerk's own styles because Clerk's CSS sits in the `clerk` layer,
 * declared before Tailwind's utilities in app/globals.css.
 */
import type { ComponentProps } from "react";
import type { ClerkProvider, SignIn, UserButton } from "@clerk/nextjs";
import { cx } from "@/lib/cx";
import { focusRing } from "@/components/ui/styles";

type ProviderProps = ComponentProps<typeof ClerkProvider>;

export const providerAppearance = {
  cssLayerName: "clerk",
  variables: {
    colorPrimary: "var(--color-ink)",
    colorPrimaryForeground: "var(--color-cream)",
    colorBackground: "var(--color-cream)",
    colorForeground: "var(--color-ink)",
    colorMuted: "var(--color-sand)",
    colorMutedForeground: "var(--color-ink-muted)",
    colorNeutral: "var(--color-ink)",
    colorBorder: "var(--color-line)",
    colorInput: "var(--color-cream)",
    colorInputForeground: "var(--color-ink)",
    colorRing: "var(--color-teal)",
    colorDanger: "var(--color-danger)",
    colorSuccess: "var(--color-teal)",
    // `@theme inline` emits no --font-sans at runtime, so point at next/font's variable.
    fontFamily: "var(--font-inter)",
    fontFamilyButtons: "var(--font-inter)",
    fontSize: "var(--text-sm)",
    borderRadius: "var(--radius-control)",
  },
} satisfies ProviderProps["appearance"];

/** Our copy. Labels stay (visually hidden) for screen readers; the design shows placeholders. */
export const localization = {
  formFieldInputPlaceholder__emailAddress: "Email address",
  formFieldInputPlaceholder__password: "Password",
  formFieldInputPlaceholder__signUpPassword: "Password",
  formFieldInputPlaceholder__firstName: "First name",
  formFieldInputPlaceholder__lastName: "Last name",
  signIn: { start: { actionText: "New to AdMuse?", actionLink: "Sign up" } },
  signUp: { start: { actionText: "Already have an account?", actionLink: "Sign in" } },
} satisfies ProviderProps["localization"];

const bigButton = "h-14 rounded-full shadow-none text-lead font-medium normal-case tracking-normal";

/** <SignIn /> and <SignUp />: flat inside our column, pill fields, Google under an OR divider. */
export const authFormAppearance = {
  options: {
    elevation: "flush",
    socialButtonsPlacement: "bottom",
    socialButtonsVariant: "blockButton",
  },
  elements: {
    rootBox: "w-full",
    cardBox: "w-full max-w-none",
    card: "gap-6 bg-transparent p-0",
    // Our page draws the tag and headline on the first step. Later steps (email code,
    // second factor) keep Clerk's header, so the screen still says what it's for.
    header: "[.cl-signIn-start_&]:hidden [.cl-signUp-start_&]:hidden",
    headerTitle: "font-display text-h2 font-bold tracking-display",
    headerSubtitle: "text-body text-ink-muted",
    main: "gap-6",
    // Fields sit 16 px apart, as drawn. Clerk's unkeyed wrappers (fields: 24 px apart;
    // label row to input: 8 px) are reached from their keyed parents.
    form: "gap-4 [&>div]:gap-4",
    formFieldRow: "gap-4",
    formField: "[&>div]:gap-0",
    // Labels are for screen readers only. The row keeps space only for an action ("Forgot password?").
    formFieldLabelRow: "mb-0 justify-end has-[.cl-formFieldAction]:mb-2",
    formFieldLabel: "sr-only",
    formFieldInput: cx(
      "h-12 max-h-none rounded-full border border-line bg-cream px-6 text-body text-ink shadow-none",
      "placeholder:text-ink-muted focus:shadow-none aria-invalid:border-danger",
      focusRing,
    ),
    formFieldInputShowPasswordButton: cx("mr-2 rounded-full text-ink", focusRing),
    formFieldAction: cx("rounded-check text-sm font-normal text-ink underline underline-offset-4 hover:text-ink-muted", focusRing),
    formFieldErrorText: "px-6 text-xs text-danger",
    formFieldCheckboxInput: "size-5 accent-teal",
    // The design has no arrow after the label; Clerk gives the icon a stable class but no element key.
    formButtonPrimary: cx(bigButton, "bg-ink text-cream after:hidden hover:bg-line [&_.cl-buttonArrowIcon]:hidden", focusRing),
    socialButtonsBlockButton: cx(bigButton, "border border-ink bg-transparent hover:bg-sand", focusRing),
    socialButtonsBlockButtonText: "text-lead font-medium text-ink",
    socialButtonsProviderIcon: "size-6",
    dividerLine: "bg-line-soft",
    dividerText: "text-body uppercase text-ink-muted",
    otpCodeFieldInput: "rounded-control border-line",
    identityPreview: "rounded-full border-line",
    alert: "rounded-control",
    footer: "bg-none",
    footerAction: "flex-wrap items-center justify-center gap-3",
    footerActionText: "text-body text-ink-muted md:text-lead",
    footerActionLink: cx(
      "inline-flex h-10 items-center whitespace-nowrap rounded-full bg-mint px-5 text-body font-medium text-ink md:text-lead",
      "hover:bg-teal hover:no-underline",
      focusRing,
    ),
  },
} satisfies ComponentProps<typeof SignIn>["appearance"];

type UserButtonAppearance = ComponentProps<typeof UserButton>["appearance"];

const popover = {
  userButtonPopoverCard: "rounded-panel border border-line bg-cream shadow-none",
  userButtonPopoverActionButton: "text-sm text-ink hover:bg-sand",
} satisfies NonNullable<UserButtonAppearance>["elements"];

/** The account menu at the bottom of the sidebar: avatar, then the name. */
export const sidebarMenuAppearance = {
  elements: {
    ...popover,
    rootBox: "w-full",
    userButtonTrigger: cx("w-full justify-start rounded-control p-2 hover:bg-sand focus:shadow-none", focusRing),
    userButtonBox: "flex-row-reverse justify-end gap-3",
    userButtonOuterIdentifier: "truncate p-0 font-display text-sm font-medium uppercase tracking-label text-ink",
    userButtonAvatarBox: "size-10 border border-line",
  },
} satisfies UserButtonAppearance;

/** The account menu in the header below 1280 px: the avatar only, sized like `Avatar`. */
export const headerMenuAppearance = {
  elements: {
    ...popover,
    userButtonTrigger: cx(
      "rounded-full ring-teal ring-offset-2 ring-offset-cream hover:ring-2 focus:shadow-none focus-visible:ring-2",
      "outline-none",
    ),
    userButtonAvatarBox: "size-10 border border-line md:size-12",
  },
} satisfies UserButtonAppearance;
