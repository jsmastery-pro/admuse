// node --import tsx --test lib/entitlements.test.mjs — entitlements from a fake Clerk `has()`.
import assert from "node:assert/strict";
import { test } from "node:test";
import { CLERK_FEATURES, entitlementsFrom, historySince } from "./entitlements.ts";

/** A fake `has()` for a user on `plan` with `features`. */
const user = (plan, features = []) => (check) =>
  "plan" in check ? check.plan === plan : features.includes(check.feature);

const ALL = Object.values(CLERK_FEATURES);

test("Clerk's default plan is Free: 10 a month, 2 variations, standard downloads, recent chats", () => {
  assert.deepEqual(entitlementsFrom(user("free_user")), {
    plan: "free",
    planName: "Free",
    generationsPerMonth: 10,
    maxVariations: 2,
    hdDownload: false,
    fullHistory: false,
  });
});

test("Pro with its features: 200 a month, 4 variations, HD, every chat", () => {
  assert.deepEqual(entitlementsFrom(user("pro", ALL)), {
    plan: "pro",
    planName: "Pro",
    generationsPerMonth: 200,
    maxVariations: 4,
    hdDownload: true,
    fullHistory: true,
  });
});

test("a feature comes from Clerk, not from the plan's name", () => {
  const withoutHd = entitlementsFrom(user("pro", [CLERK_FEATURES.fourVariations, CLERK_FEATURES.fullHistory]));
  assert.equal(withoutHd.hdDownload, false);
  assert.equal(withoutHd.generationsPerMonth, 200);
});

test("no session claims at all is Free", () => {
  assert.equal(entitlementsFrom(() => false).plan, "free");
});

test("Free sees 30 days of chats; full_history sees all", () => {
  const now = new Date("2026-12-01T12:00:00Z");
  assert.equal(historySince(entitlementsFrom(user("free_user")), now)?.toISOString(), "2026-11-01T12:00:00.000Z");
  assert.equal(historySince(entitlementsFrom(user("pro", ALL)), now), null);
});
