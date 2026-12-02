/**
 * What the profile pages read from Clerk (plan 13). Clerk owns identity and billing, so
 * nothing here is copied into our database: it is read per request and shown.
 *
 * Server only (it uses the secret key through `@clerk/nextjs/server`).
 */
import { cache } from "react";
import { clerkClient, currentUser } from "@clerk/nextjs/server";
import { z } from "zod";
import { CLERK_PRO_PLAN } from "@/lib/entitlements";
import type { ProSubscription } from "@/lib/plan-dates";
import { withTimeout } from "@/lib/timeout";

const CLERK_TIMEOUT_MS = 8_000;

/** The signed-in user, as the profile shows them: plain values only, safe to pass to the client. */
export type ProfileUser = {
  name: string;
  email: string | null;
  imageUrl: string;
  /** False when Clerk shows its generated avatar (no photo uploaded). */
  hasImage: boolean;
  createdAt: Date;
  passwordEnabled: boolean;
  /** Connected sign-in providers, e.g. `google`. */
  connected: { provider: string; email: string }[];
};

/**
 * One Backend API read per request, shared by every part of the page (React `cache`).
 * Null when signed out; callers have already called `requireUserId()`.
 */
export const getProfileUser = cache(async (): Promise<ProfileUser | null> => {
  const user = await withTimeout(currentUser(), CLERK_TIMEOUT_MS, "Clerk currentUser");
  if (!user) return null;
  const email = user.primaryEmailAddress?.emailAddress ?? null;
  return {
    name: user.fullName?.trim() || user.firstName || email?.split("@")[0] || "Your account",
    email,
    imageUrl: user.imageUrl,
    hasImage: user.hasImage,
    createdAt: new Date(user.createdAt),
    passwordEnabled: user.passwordEnabled,
    connected: user.externalAccounts.map((account) => ({
      provider: account.provider.replace(/^oauth_/, ""),
      email: account.emailAddress,
    })),
  };
});

/** The parts of Clerk's `BillingSubscription` we read, checked at the boundary (invariant 9). */
const Subscription = z.object({
  nextPayment: z.object({ date: z.number() }).nullable(),
  subscriptionItems: z.array(
    z.object({
      periodEnd: z.number().nullable(),
      canceledAt: z.number().nullable(),
      plan: z.object({ slug: z.string() }).nullable(),
    }),
  ),
});

/**
 * The user's subscription, for the Pro billing date. Null if Clerk fails, times out or
 * answers in a shape we don't expect: the panel then says the date is unavailable.
 */
export async function readProSubscription(userId: string): Promise<ProSubscription | null> {
  try {
    const client = await clerkClient();
    const answer = Subscription.parse(
      await withTimeout(client.billing.getUserBillingSubscription(userId), CLERK_TIMEOUT_MS, "Clerk billing subscription"),
    );
    const pro = answer.subscriptionItems.find((item) => item.plan?.slug === CLERK_PRO_PLAN) ?? null;
    return {
      nextPaymentAt: answer.nextPayment?.date ?? null,
      proItem: pro && { periodEnd: pro.periodEnd, canceledAt: pro.canceledAt },
    };
  } catch (error) {
    console.error("[profile] couldn't read the billing subscription", error instanceof Error ? error.message : error);
    return null;
  }
}
