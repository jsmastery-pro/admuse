// node --import tsx --test lib/entitlements.test.mjs — entitlements from a fake Clerk `has()`.
import assert from "node:assert/strict";
import { test } from "node:test";
import { CLERK_FEATURES, entitlementsFrom, historySince } from "./entitlements.ts";

const ALL = Object.values(CLERK_FEATURES);

/**
 * A fake `has()` that reads scoped claims the way `@clerk/shared` does: `user:x` matches only
 * the person's, `org:x` only the active team's, and a bare `x` matches either.
 */
const session = ({ userPlan = "free_user", userFeatures = [], orgPlan = null, orgFeatures = [] } = {}) => (check) => {
  const [list, value] = "plan" in check
    ? [{ user: [userPlan], org: orgPlan ? [orgPlan] : [] }, check.plan]
    : [{ user: userFeatures, org: orgFeatures }, check.feature];
  const [scope, id] = value.includes(":") ? value.split(":") : [null, value];
  if (scope === "user") return list.user.includes(id);
  if (scope === "org") return list.org.includes(id);
  return [...list.user, ...list.org].includes(id);
};

const PRO = { userPlan: "pro", userFeatures: ALL };

test("Clerk's default plan is Free: 10 a month, 2 variations, standard downloads, recent chats", () => {
  assert.deepEqual(entitlementsFrom(session(), "personal"), {
    plan: "free",
    planName: "Free",
    for: "personal",
    generationsPerMonth: 10,
    maxVariations: 2,
    hdDownload: false,
    fullHistory: false,
  });
});

test("Pro with its features: 200 a month, 4 variations, HD, every chat", () => {
  assert.deepEqual(entitlementsFrom(session(PRO), "personal"), {
    plan: "pro",
    planName: "Pro",
    for: "personal",
    generationsPerMonth: 200,
    maxVariations: 4,
    hdDownload: true,
    fullHistory: true,
  });
});

test("a feature comes from Clerk, not from the plan's name", () => {
  const withoutHd = entitlementsFrom(
    session({ userPlan: "pro", userFeatures: [CLERK_FEATURES.fourVariations, CLERK_FEATURES.fullHistory] }),
    "personal",
  );
  assert.equal(withoutHd.hdDownload, false);
  assert.equal(withoutHd.generationsPerMonth, 200);
});

test("no session claims at all is Free, or a free team", () => {
  assert.equal(entitlementsFrom(() => false, "personal").plan, "free");
  assert.equal(entitlementsFrom(() => false, "team").plan, "free_team");
});

test("a team without the Team plan can't generate", () => {
  const team = entitlementsFrom(session({ orgPlan: "free_org" }), "team");
  assert.equal(team.plan, "free_team");
  assert.equal(team.generationsPerMonth, 0);
});

test("a Pro user in a free team gets the free team's limits, not Pro's", () => {
  const team = entitlementsFrom(session({ ...PRO, orgPlan: "free_org" }), "team");
  assert.deepEqual(
    { plan: team.plan, limit: team.generationsPerMonth, variations: team.maxVariations, hd: team.hdDownload, history: team.fullHistory },
    { plan: "free_team", limit: 0, variations: 2, hd: false, history: false },
  );
});

test("a free user in a Team team gets the team's 600, 4 variations, HD and history", () => {
  const team = entitlementsFrom(session({ orgPlan: "team", orgFeatures: ALL }), "team");
  assert.deepEqual(
    { plan: team.plan, name: team.planName, limit: team.generationsPerMonth, variations: team.maxVariations, hd: team.hdDownload, history: team.fullHistory },
    { plan: "team", name: "Team", limit: 600, variations: 4, hd: true, history: true },
  );
  // Back in Personal, the same session is Free again.
  assert.equal(entitlementsFrom(session({ orgPlan: "team", orgFeatures: ALL }), "personal").plan, "free");
});

test("Free sees 30 days of chats; full_history sees all", () => {
  const now = new Date("2026-12-01T12:00:00Z");
  assert.equal(historySince(entitlementsFrom(session(), "personal"), now)?.toISOString(), "2026-11-01T12:00:00.000Z");
  assert.equal(historySince(entitlementsFrom(session(PRO), "personal"), now), null);
});
