import { connection } from "next/server";
import { SAMPLE_USER_ID } from "@/lib/data/sample/store";

/**
 * Who is asking. First line of every page, layout, route handler and server action.
 *
 * PLACEHOLDER until the auth plan: there is no Clerk yet, so every request is the
 * sample user. It still waits for the request (`connection()`), like Clerk's
 * `auth()` will, so pages already have the Suspense boundaries the real check needs.
 * Replace the body with Clerk before any deployment.
 */
export async function requireUserId(): Promise<string> {
  await connection();
  return SAMPLE_USER_ID;
}
