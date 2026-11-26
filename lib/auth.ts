import { auth } from "@clerk/nextjs/server";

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
