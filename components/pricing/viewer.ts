import { auth } from "@clerk/nextjs/server";
import { unstable_rethrow } from "next/navigation";

/**
 * Who is looking at a public page (pricing), or null when signed out.
 *
 * Not an access check: `/pricing` is on the proxy's allow-list, so it uses `auth()`
 * instead of `requireUserId()`, which would send a signed-out visitor to sign-in.
 * Nothing private is read here. If Clerk can't answer, the visitor is treated as signed
 * out: the plans still show and every button leads to sign-up, which is always safe.
 * `unstable_rethrow` lets Next's own signals (request-time APIs in a prerender) through.
 *
 * It reads the request, so callers render inside a Suspense boundary (Cache Components).
 */
export async function viewerId(): Promise<string | null> {
  try {
    const { userId } = await auth();
    return userId;
  } catch (error) {
    unstable_rethrow(error);
    console.error("pricing: couldn't read the session; showing the signed-out view", error);
    return null;
  }
}
