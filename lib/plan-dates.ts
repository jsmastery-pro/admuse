/**
 * The date on the profile's plan panel (plan 13), as pure functions so `node --test`
 * covers them. No imports.
 *
 * - Pro, renewing: "Next billing date", Clerk's `nextPayment.date`.
 * - Pro, cancelled: "Pro until", the Pro item's `periodEnd` (Clerk keeps Pro until then).
 * - Free: "Generations reset", the 1st of next month in UTC: limits count per UTC calendar month.
 */

/** What we read from Clerk's `BillingSubscription` (validated in `lib/clerk/profile.ts`). */
export type ProSubscription = {
  nextPaymentAt: number | null;
  /** The `pro` item, if the subscription has one. */
  proItem: { periodEnd: number | null; canceledAt: number | null } | null;
};

export type PlanDate = { label: "Next billing date" | "Pro until" | "Generations reset"; date: Date };

/** The 1st of the month after `now`, 00:00 UTC. */
export function nextMonthStart(now: Date): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
}

/** The panel's date, or null when Clerk didn't say (the panel shows "unavailable"). */
export function planDate(plan: "free" | "pro", subscription: ProSubscription | null, now: Date): PlanDate | null {
  if (plan === "free") return { label: "Generations reset", date: nextMonthStart(now) };
  if (!subscription) return null;
  const { proItem, nextPaymentAt } = subscription;
  if (proItem?.canceledAt != null && proItem.periodEnd != null) {
    return { label: "Pro until", date: new Date(proItem.periodEnd) };
  }
  if (nextPaymentAt != null) return { label: "Next billing date", date: new Date(nextPaymentAt) };
  return null;
}

/** "Oct 27, 2027", in UTC so the server and every viewer agree. */
export function formatDay(date: Date): string {
  return date.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
}

/** "Oct 2026", for "Member since". */
export function formatMonth(date: Date): string {
  return date.toLocaleDateString("en-US", { month: "short", year: "numeric", timeZone: "UTC" });
}
