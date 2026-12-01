import { auth } from "@clerk/nextjs/server";
import { entitlementsFrom, type Entitlements } from "@/lib/entitlements";

/**
 * Who is asking. First line of every page, layout, route handler and server action.
 *
 * This is the real check; `proxy.ts` is only an early, optimistic redirect that can
 * miss a path. Signed out, `auth.protect()` redirects a page to sign-in, answers a
 * server action with 401 and a route handler with 404, before any data is read.
 * `npm run check:auth` proves every server action and route handler calls it first.
 *
 * It reads the request, so callers render inside a Suspense boundary (Cache Components).
 */
export async function requireUserId(): Promise<string> {
  const { userId } = await auth.protect();
  return userId;
}

/**
 * What the caller's plan allows (plan 12), read from Clerk Billing's claims in the session
 * token on every request: no network call. Call it after `requireUserId()`, and pass the
 * numbers on (the charge takes `generationsPerMonth` as its limit). See `lib/entitlements.ts`.
 */
export async function getEntitlements(): Promise<Entitlements> {
  const { has } = await auth();
  return entitlementsFrom(has);
}
