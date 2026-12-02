import { test } from "node:test";
import assert from "node:assert/strict";
import { formatDay, formatMonth, nextMonthStart, planDate } from "./plan-dates.ts";

const now = new Date("2026-12-02T16:00:00Z");

test("Free resets on the 1st of next month, UTC, across a year end", () => {
  assert.deepEqual(planDate("free", null, now), { label: "Generations reset", date: new Date("2027-01-01T00:00:00Z") });
  assert.equal(nextMonthStart(new Date("2026-03-31T23:59:59Z")).toISOString(), "2026-04-01T00:00:00.000Z");
});

test("Pro renewing shows Clerk's next payment date", () => {
  const at = Date.parse("2027-01-02T10:00:00Z");
  const result = planDate("pro", { nextPaymentAt: at, proItem: { periodEnd: at, canceledAt: null } }, now);
  assert.equal(result?.label, "Next billing date");
  assert.equal(formatDay(result.date), "Jan 2, 2027");
});

test("Pro cancelled shows Pro until the period ends", () => {
  const end = Date.parse("2026-12-20T00:00:00Z");
  const result = planDate("pro", { nextPaymentAt: null, proItem: { periodEnd: end, canceledAt: Date.parse("2026-12-01T00:00:00Z") } }, now);
  assert.deepEqual(result, { label: "Pro until", date: new Date(end) });
});

test("Pro with nothing from Clerk gives null, not a guess", () => {
  assert.equal(planDate("pro", null, now), null);
  assert.equal(planDate("pro", { nextPaymentAt: null, proItem: null }, now), null);
});

test("dates format in UTC", () => {
  assert.equal(formatDay(new Date("2027-10-27T23:30:00Z")), "Oct 27, 2027");
  assert.equal(formatMonth(new Date("2026-10-01T00:30:00Z")), "Oct 2026");
});
