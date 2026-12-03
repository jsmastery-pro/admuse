/**
 * Team members, read from Clerk per request (plan 19). Clerk owns who is in a team and
 * their names, so nothing here is copied into our database (one owner per kind of data).
 *
 * Server only (it uses the secret key through `@clerk/nextjs/server`). Every call has a
 * timeout (invariant 10).
 */
import { cache } from "react";
import { clerkClient } from "@clerk/nextjs/server";
import { withTimeout } from "@/lib/timeout";

const CLERK_TIMEOUT_MS = 8_000;
/** A team has at most 5 members (lib/plans.ts); one page of 100 covers it with room to spare. */
const PAGE = 100;

/** How a person shows in a team chat. Plain values, safe to pass to the client. */
export type Member = { name: string; imageUrl: string | null };

/**
 * The team's members by user id, for "who sent it" in team chats. One Backend API read per
 * request (React `cache`). On any failure an empty map: names fall back to "Teammate", and
 * nothing else depends on this. Someone no longer in the map is a former member.
 */
export const teamMembers = cache(async (orgId: string): Promise<Map<string, Member>> => {
  try {
    const client = await clerkClient();
    const { data } = await withTimeout(
      client.organizations.getOrganizationMembershipList({ organizationId: orgId, limit: PAGE }),
      CLERK_TIMEOUT_MS,
      "Clerk organization members",
    );
    const members = new Map<string, Member>();
    for (const membership of data) {
      const user = membership.publicUserData;
      if (!user?.userId) continue;
      const name = [user.firstName, user.lastName].filter(Boolean).join(" ").trim() || user.identifier.split("@")[0] || "Teammate";
      members.set(user.userId, { name, imageUrl: user.hasImage ? user.imageUrl : null });
    }
    return members;
  } catch (error) {
    console.error("[members]", orgId, error instanceof Error ? error.message : error);
    return new Map();
  }
});

/**
 * The teams this person is the only admin of (their names). Deleting the account is refused
 * while this isn't empty: a team with no admin can't manage members or billing.
 * Throws if Clerk fails, so deletion stops instead of guessing.
 */
export async function teamsWhereOnlyAdmin(userId: string): Promise<string[]> {
  const client = await clerkClient();
  const { data: memberships } = await withTimeout(
    client.users.getOrganizationMembershipList({ userId, limit: PAGE }),
    CLERK_TIMEOUT_MS,
    "Clerk user memberships",
  );
  const alone: string[] = [];
  for (const membership of memberships) {
    if (membership.role !== "org:admin") continue;
    const { data: admins } = await withTimeout(
      client.organizations.getOrganizationMembershipList({ organizationId: membership.organization.id, role: ["org:admin"], limit: 2 }),
      CLERK_TIMEOUT_MS,
      "Clerk organization admins",
    );
    if (admins.length < 2) alone.push(membership.organization.name);
  }
  return alone;
}
