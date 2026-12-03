import { auth } from "@clerk/nextjs/server";
import { entitlementsFrom, type Entitlements } from "@/lib/entitlements";
import type { Caller } from "@/lib/data/types";

/**
 * Who is asking. First line of every page, layout, route handler and server action
 * (or `requireWorkspace()`, which calls it).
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
 * Who is asking, and in which workspace (plan 19): the active Clerk organization if there
 * is one (a team), otherwise the person's Personal workspace (id = their user id).
 *
 * The workspace comes only from the signed session, never from a URL, a form or a body:
 * Clerk's `<OrganizationSwitcher />` changes it. Every `lib/data/` read filters by
 * `workspaceId`, so a chat in another workspace is "not found" (invariant 1). A member
 * removed from a team keeps the team in their token until it refreshes (about 60 s).
 */
export async function requireWorkspace(): Promise<Caller & { isAdmin: boolean }> {
  const { userId, orgId, orgRole } = await auth.protect();
  if (orgId) return { userId, workspaceId: orgId, kind: "team", isAdmin: orgRole === "org:admin" };
  return { userId, workspaceId: userId, kind: "personal", isAdmin: true };
}

/**
 * What the active workspace's plan allows (plans 12 and 19), read from Clerk Billing's
 * claims in the session token on every request: no network call. In a team it is the
 * team's plan, never the person's (`lib/entitlements.ts` scopes every check). Call it after
 * `requireWorkspace()`, and pass the numbers on (the charge takes `generationsPerMonth`).
 */
export async function getEntitlements(): Promise<Entitlements> {
  const { has, orgId } = await auth();
  return entitlementsFrom(has, orgId ? "team" : "personal");
}

/** The person's own plan, whatever workspace is active: Profile and account deletion. */
export async function getPersonalEntitlements(): Promise<Entitlements> {
  const { has } = await auth();
  return entitlementsFrom(has, "personal");
}
