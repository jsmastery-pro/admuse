/**
 * How Clerk's components look, in one place (plans 03, 04). The sign-in and sign-up
 * forms are our own markup (plan 04), so only Clerk's account menu and profile modal remain.
 *
 * - `providerAppearance` goes on <ClerkProvider>: variables that point at our tokens,
 *   so every Clerk surface (including the profile modal) uses our colors and fonts.
 * - The two menu appearances go on each <UserButton />. Their `elements` classes stay
 *   on that component; on the provider they would leak into the profile modal
 *   (AGENTS.md, Clerk theming).
 *
 * Classes beat Clerk's own styles because Clerk's CSS sits in the `clerk` layer,
 * declared before Tailwind's utilities in app/globals.css.
 */
import type { ComponentProps } from "react";
import type { ClerkProvider, UserButton, UserProfile } from "@clerk/nextjs";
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

type UserButtonAppearance = ComponentProps<typeof UserButton>["appearance"];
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

const popover = {
  userButtonPopoverCard: "rounded-panel border border-line bg-cream shadow-none",
  userButtonPopoverActionButton: "text-sm text-ink hover:bg-sand",
  // Our own items (Profile, plan 13) use Clerk's custom-item element, muted by default.
  userButtonPopoverCustomItemButton: "text-sm text-ink hover:bg-sand",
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
