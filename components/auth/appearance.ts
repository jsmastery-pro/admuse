/**
 * How Clerk's components look, in one place (plans 03, 04). The sign-in and sign-up
 * forms are our own markup (plan 04), and so is the account menu (plan 19), so only Clerk's modals remain.
 *
 * - `providerAppearance` goes on <ClerkProvider>: variables that point at our tokens,
 *   so every Clerk surface (including the profile modal) uses our colors and fonts.
 * - The account menu is our own (`app/(app)/_components/account-menu.tsx`, plan 19 rework):
 *   one control for the account and the active team, opening Clerk's modals for the rest.
 *
 * Classes beat Clerk's own styles because Clerk's CSS sits in the `clerk` layer,
 * declared before Tailwind's utilities in app/globals.css.
 */
import type { ComponentProps } from "react";
import type { ClerkProvider, UserProfile } from "@clerk/nextjs";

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

type UserProfileAppearance = ComponentProps<typeof UserProfile>["appearance"];

/**
 * Clerk's account screens embedded on /profile/settings (plan 13): full width inside our
 * frame, our panel border instead of Clerk's shadow. Clerk's own "Delete account" section
 * is hidden: deletion goes through our button, which removes our data first.
 */
export const userProfileAppearance = {
  elements: {
    rootBox: "w-full",
    cardBox: "w-full max-w-none rounded-panel border border-line shadow-none",
    navbar: "border-line-soft",
    profileSection__danger: "hidden",
  },
} satisfies UserProfileAppearance;

/** Clerk's words in AdMuse's (plan 19): an organization is a "team" in Clerk's own modals. */
export const providerLocalization = {
  organizationSwitcher: {
    personalWorkspace: "Personal",
    action__createOrganization: "Create team",
    action__manageOrganization: "Manage team",
  },
  createOrganization: { title: "Create team" },
} satisfies ProviderProps["localization"];
