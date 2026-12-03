// node --test lib/plans.test.mjs — Node 24 runs the TypeScript file directly.
import assert from "node:assert/strict";
import { test } from "node:test";
import { PLANS, planLines } from "./plans.ts";

const text = (key, plan) => planLines(key, plan).map((line) => `${line.strong ?? ""}${line.rest}`);

test("Pro gives at least what Free gives", () => {
  assert.ok(PLANS.pro.generationsPerMonth >= PLANS.free.generationsPerMonth);
  assert.ok(PLANS.pro.maxVariations >= PLANS.free.maxVariations);
  assert.ok(PLANS.pro.priceUsd > PLANS.free.priceUsd);
});

test("variation caps fit what createChat accepts (1 to 4)", () => {
  for (const plan of Object.values(PLANS)) {
    assert.ok(Number.isInteger(plan.maxVariations) && plan.maxVariations >= 1 && plan.maxVariations <= 4);
  }
});

test("Free's bullets come from its numbers", () => {
  assert.deepEqual(text("free"), [
    "10 generations / month",
    "2 variations per prompt",
    "Edit, background and remove",
    "Downloads in 1:1, 4:5 and 16:9",
    "Chats from the last 30 days",
  ]);
});

test("Pro's bullets come from its numbers and features", () => {
  assert.deepEqual(text("pro"), [
    "200 generations / month",
    "4 variations per prompt",
    "HD downloads",
    "Full chat history",
  ]);
});

test("Team's bullets say the pool is shared and how many members", () => {
  assert.deepEqual(text("team"), [
    "600 generations / month, shared",
    "5 team members",
    "4 variations per prompt",
    "HD downloads",
    "Full chat history",
  ]);
});

test("Team gives at least what Pro gives, a free team generates nothing", () => {
  assert.ok(PLANS.team.generationsPerMonth >= PLANS.pro.generationsPerMonth);
  assert.ok(PLANS.team.maxVariations >= PLANS.pro.maxVariations);
  assert.equal(PLANS.free_team.generationsPerMonth, 0);
  assert.equal(PLANS.free_team.members, PLANS.team.members); // nobody is dropped when a team buys
});

test("a changed number changes the bullet", () => {
  assert.equal(text("pro", { ...PLANS.pro, generationsPerMonth: 1000 })[0], "1,000 generations / month");
});
