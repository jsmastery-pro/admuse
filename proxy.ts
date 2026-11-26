import { clerkMiddleware } from "@clerk/nextjs/server";

/**
 * Paths anyone may open, with everything under them. Everything else needs a
 * session: private by default, so a new page is never public by accident.
 */
const PUBLIC_PATHS = ["/sign-in", "/sign-up", "/pricing"];

function isPublic(pathname: string) {
  return PUBLIC_PATHS.some((path) => pathname === path || pathname.startsWith(`${path}/`));
}

/**
 * The optimistic gate: send signed-out visitors to sign-in early, and come back
 * afterwards (`redirect_url`). It is a convenience, not the security boundary:
 * `requireUserId()` in `lib/auth.ts` checks again wherever data is read or written.
 */
export default clerkMiddleware(async (auth, request) => {
  if (isPublic(request.nextUrl.pathname)) return;

  const { isAuthenticated, redirectToSignIn } = await auth();
  if (!isAuthenticated) return redirectToSignIn();
});

export const config = {
  matcher: [
    // Every page, except Next.js internals and static files.
    "/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
    // API routes always, so `auth()` has the session there.
    "/(api|trpc)(.*)",
  ],
};
