# 12 · Billing and credits

Status: done

<!-- review → approved → done, or dropped. Only the user approves. -->

**Request:** "Now connect real billing with Clerk Billing using the clerk billing skill. The Upgrade button opens Clerk's checkout, and each user's limits and Pro features come from their plan in Clerk, checked on the server every time. Every paid action spends the user's monthly generations, gives them back when a job fails, and can never charge twice or go over the limit, even with a double click, a retry or five requests at once. Show the plan and generations left in the studio."

## Goal

A Free user presses Upgrade to Pro on `/pricing`, pays in Clerk's checkout drawer (test card in development), and from then on gets 200 generations a month, 4 variations, full-resolution downloads and every chat. Every Generate, Edit, Background, Remove and 16:9 fill takes generations from this month's count in the same transaction that queues its jobs. A failed job gives them back. No click pattern can charge twice or push the count past the plan's limit. The studio header shows "FREE · 3 left" (or "PRO · 182 left"), and the composer says what a press costs and how many are left of how many.

## Out of scope

- The sweeper and `npm run audit:credits` (lesson 12). This plan proves the ledger invariant inside `check:credits` for its own fixtures only.
- An AI upscale for HD. HD here means a full-resolution crop (0 generations).
- Billing webhooks. We never copy plan state, so there is nothing to sync.
- Annual prices, trials, organizations, a production Stripe account, and deploying.
- Fixing the seed account's `used = 7` from plan 05. It doesn't match its zero-cost ledger, and lesson 12's audit will report it.

## Decisions

- **HD downloads = full resolution (user's choice).** Pro downloads 1:1 at 1536², 4:5 at 1536×1920 and 16:9 at 1920×1080, the most the stored pixels allow (results are about 1536×2048; the fill is 1920×1080). Free downloads 1:1 at 1080², 4:5 at 1080×1350 and 16:9 at 1280×720. Both are signed crops and cost 0. On-screen sizes don't change.
- **Free history = the last 30 days (user's choice).** Free's sidebar lists chats active (`updatedAt`) in the last 30 days. Opening an older chat by link shows "This chat is older than 30 days. Pro keeps every chat." with an Upgrade link. It isn't a 404: the chat is still yours, and nothing is deleted. `FREE_HISTORY_DAYS = 30` lives in `lib/plans.ts`, and Free's bullet becomes "Chats from the last 30 days".
- **Studio shows plan and generations (user's choice).** The header pill reads "FREE · 3 left" ("PRO · 182 left") and links to `/pricing`. Phones show "3 left". The composer's line reads "Uses 2 · 3 of 10 left this month." When a press doesn't fit, it reads "Not enough generations left this month." plus, on Free, an "Upgrade to Pro" link.
- **Real budget: 2 generations (user's choice).** One Free Generate (2 ads) in the browser. Everything else is proven on the database at 0 cost.
- **Which plan comes from `has({ plan: "pro" })`; numbers come from `PLANS[plan]`; Pro features come from `has({ feature })`.** Clerk has no field for "200 generations", so limits stay ours. Anything that isn't Pro is Free, including Clerk's auto-created default plan (`free_user`), whose slug we never check. Per the clerk-billing skill, capabilities are gated by feature (`four_variations`, `hd_download`, `full_history`), so they can be moved between plans in Clerk.
- **`npm run check:billing` keeps Clerk and `lib/plans.ts` in step.** It reads Clerk's user plans with the Backend API and fails unless: billing is on; the `pro` plan costs $19.00 USD a month; its features are exactly the three slugs; the default Free plan has none of them; and `NEXT_PUBLIC_CLERK_PRO_PLAN_ID` is the `pro` plan's id. This answers plan 11's "price in two places" trade-off: two places, one check.
- **Checked on the server on every request.** Each paid action and each page read calls `getEntitlements()` after `requireUserId()`. `has()` reads the signed session token: there's no network call, and the token is never older than about 60 s. Rejected: `getUserBillingSubscription()` on every press, which would add a network call to every Generate.
- **Upgrade opens Clerk's drawer** with `<CheckoutButton planId={NEXT_PUBLIC_CLERK_PRO_PLAN_ID} planPeriod="month" for="user">` (`@clerk/nextjs/experimental`, pinned at 7.10.10) wrapped around our yellow button. On completion: `session.reload()`, then `router.refresh()`, so the next server read sees Pro. The id is in an env var (not secret) rather than fetched per render, and `check:billing` proves it's right.
- **Pricing for a Pro user:** the Pro card says "Current plan" plus a "Manage plan" link (`SubscriptionDetailsButton`, Clerk's drawer for cancelling). The Free card says "Included in Pro." The account menu's "Manage account" also gets Clerk's Billing tab.
- **Costs become real:** `GENERATE_COST_PER_VARIATION`, `EDIT_COST` and `FILL_COST` go to 1, as AGENTS.md already says.
- **Over-limit text:** "Not enough generations left this month." On Free, it adds "Pro has 200."
- **A cheap pre-check before `confirmUpload`.** Generate first reads this month's `used`, and stops early if the press can't fit, so a hopeless press doesn't spend an Admin API call. It's an optimization, not the guard: the guard is the conditional update.

## Context

- Skills: `clerk-billing` (SKILL.md, `references/billing-components.md`, `references/b2c-patterns.md`), `prisma-client-api`.
- Read: `docs/data-model.md` §3 (UsageMonth: "the limit isn't stored", the audit invariant) and §4 (the charge SQL, fail-and-refund, fill once); `lib/data/{chats,edits,renditions,usage,downloads,images}.ts`; `lib/jobs/transitions.ts` (`fail()` already refunds by compare-and-set); `lib/actions/{generate,edit,fill}.ts` (costs 0); `app/(app)/(studio)/actions.ts`; `components/studio/{new-chat,chat-studio,usage-pill,preview-panel}.tsx`; `components/pricing/plan-action.tsx`; `lib/plans.ts`; `scripts/check-db.ts` (fixture pattern).
- Installed: `@clerk/nextjs@7.10.10`, `@clerk/backend@3.33.1` (`BillingAPI.getPlanList`, `getUserBillingSubscription`), `CheckoutButton` and `SubscriptionDetailsButton` in `@clerk/nextjs/experimental`, Clerk CLI `npx clerk@4.4.0` (cached, used in plan 03).
- Clerk today: `GET /v1/billing/plans` → `billing_not_enabled`.
- Builds on: plans 05 (UsageMonth, CHECK `used >= 0`, CHECK `cost >= 0`), 07–10 (every paid path already has an idempotency key and a queuing transaction), 11 (`lib/plans.ts`, pricing buttons).

## Design

- **Principle:** *the database is the referee.* A charge is one conditional `UPDATE … WHERE used + cost <= limit` in the same transaction as the jobs it pays for. Postgres row locks put concurrent presses in line, and each one re-checks the condition against the committed count, so no interleaving can exceed the limit. Uniqueness makes a repeat find the first attempt instead of paying again. No code ever reads "how many are left" and then writes.
- **Data:** no schema change and no migration. `UsageMonth(userId, month, used)` with CHECK `used >= 0` and `Generation.cost` with CHECK `cost >= 0` already exist. Unique `Message(userId, idempotencyKey)`, unique `Generation(userId, idempotencyKey)` and the partial unique `Generation_one_rendition_key` already make repeats collide.
- **New code:**
  - `lib/entitlements.ts` (pure, no imports but `lib/plans.ts`): `entitlementsFrom(has) → { plan, planName, generationsPerMonth, maxVariations, hdDownload, fullHistory }`. It is the only code that names a Clerk plan or feature slug.
  - `lib/auth.ts`: `getEntitlements()` = `entitlementsFrom((await auth()).has)`.
  - `lib/data/usage.ts`: `charge(tx, userId, month, cost, limit): Promise<boolean>`. It does `createMany … skipDuplicates`, then `updateMany({ where: { userId, month, used: { lte: limit - cost } }, data: { used: { increment: cost } } })`, which is one `UPDATE` statement, and returns `count === 1`. `getUsage(userId, entitlements)` returns `{ plan, planName, used, limit, maxVariations }`.
- **Flow (Generate):**
  1. `requireUserId()` → zod → `getEntitlements()` → refuse if `variations > maxVariations` → pre-check `used + cost <= limit` (read only).
  2. [network call] `confirmUpload`.
  3. [transaction] User → Chat → Asset → Message (the key; a repeat gets P2002 here and rolls back) → N Generations at cost 1 → `charge(…, N, limit)`. 0 rows: throw `OverLimit`, and everything rolls back.
  4. `refresh()` → `redirect`, then `after()` → `runJobs`.
  - Edit/Background/Remove: the same, with cost 1 after the Message.
  - Fill: cost 1 after the Generation insert. P2002 (this key, or a live fill on that version) rolls the charge back with it and returns the existing job.
- **Flow (job fails):** unchanged `fail()`. [transaction] compare-and-set queued|running → failed, then `used -= cost` for the month it was charged. 0 rows means it already failed or finished, so nothing is refunded twice.
- **Flow (checkout):** [network call, browser ↔ Clerk] drawer → `onSubscriptionComplete` → `session.reload()` → `router.refresh()` → the server's `has({ plan: "pro" })` is true on the next request.
- **Invariants:**
  - 1 holds: every new read and write is scoped by `userId`, and an older chat is still found by `id AND userId`.
  - 2 is what this plan delivers: credits move only in transactions with their jobs, by conditional increment.
  - 3: a repeat key returns the existing job and charges nothing, because the charge is inside the transaction the P2002 rolls back.
  - 4: unchanged; the refund rides the failing compare-and-set.
  - 5: `confirmUpload` and checkout sit outside every transaction.
  - 9: the variation count is checked against entitlements on the server.
- **Failure modes:**
  - Over limit: rollback, nothing saved, the user sees the over-limit text.
  - Crash after commit: jobs queued and charged; the existing repeat path re-kicks them.
  - Job fails or times out: refunded in `fail()`.
  - Server dies mid-job: the job stays running and charged until lesson 12's sweeper fails it and refunds (known gap, already in the data model).
  - Clerk token stale after a plan change: at most about 60 s of old limits. A downgrade with `used` above the new limit only blocks further charges.
  - Checkout fails: Clerk shows it in the drawer, and nothing on our side changes.
  - `auth()` fails in an action: `requireUserId()` throws first.
- **Trade-offs:**
  - Chosen: the plan from the token's claims plus limits in code, kept honest by `check:billing`. Rejected: a Backend API subscription read per press (fresher, but a network call on every Generate, and it would need a timeout and retry policy).
  - Chosen: a monthly counter row with a conditional update. Rejected: summing the ledger under `SELECT … FOR UPDATE` (more reads, same safety; the data model already chose the counter).

## Cost

Generate = 1 per variation; Edit, Background, Remove = 1; 16:9 fill = 1, once per version; headline, crop and download = 0. Tests: `check:credits` and `check:billing` cost 0. The real budget is **2 generations** (one Free Generate). Checkout uses Clerk's development gateway and test card: $0.

## Steps

- [x] 1. Clerk setup (external change, development instance only): `npx clerk@4.4.0 enable billing --for user`; `config pull --keys billing`; add plan `pro` (Pro, 1900 USD, monthly, user) and features `four_variations`, `hd_download`, `full_history` attached to it; `config patch --dry-run`, show the diff, then apply. Check Organizations membership is optional if organizations are on. Put the plan id in `.env` as `NEXT_PUBLIC_CLERK_PRO_PLAN_ID`, and name it in `.env.example`. (check: `GET /v1/billing/plans` lists `pro` with its features)
- [x] 2. `scripts/check-billing.ts` + `npm run check:billing`. (check: all ✅; editing the env id to something wrong makes it ❌)
- [x] 3. `lib/entitlements.ts` + `lib/entitlements.test.mjs` (a fake `has`: free, pro, pro without one feature), `getEntitlements()` in `lib/auth.ts`, and `FREE_HISTORY_DAYS` plus the history bullet in `lib/plans.ts`. (check: `npm test`)
- [x] 4. The charge: `charge()` in `usage.ts`; `createChatWithPhoto`, `queueEdit` and `queueFill` take `limit` and return `over_limit`; costs set to 1; actions call `getEntitlements()`, check variations and pass the limit; over-limit texts. (check: `typecheck`; `check:db` still ✅)
- [x] 5. `scripts/check-credits.ts` + `npm run check:credits`, on the database, with throwaway users it deletes at the end. Cases:
  - (a) exactly at the limit: allowed;
  - (b) one over: refused with nothing written;
  - (c) a double click with the same key: one chat, one charge;
  - (d) five at once with the same key: one chat, one charge;
  - (e) five Generates at once with different keys and room for two: exactly 2 saved, 3 `over_limit`, `used == limit`;
  - (f) five Edits at once with 3 left: exactly 3;
  - (g) five fill presses at once on one version: 1 job, 1 charge;
  - (h) a failed job refunds once; a second fail and a complete-after-fail change nothing;
  - (i) a job charged last month refunds last month;
  - (j) after every case, `used == SUM(cost)` of the month's non-failed jobs;
  - (k) the Free (2) and Pro (4) variation caps from `entitlementsFrom`.

  (check: all ✅, 0 generations)
- [x] 6. Pro features on the server: download sizes by `hdDownload` (`getDownload(userId, adId, format, entitlements)`); `listChats` and `getChat` take `historyDays` (30 or none), and the chat page shows the older-chat notice. (check: `check:db` ownership still ✅; signed URLs carry `w_1080` for Free and `w_1536` for Pro)
- [x] 7. UI: the usage pill (plan + left, links to `/pricing`); composer lines in `new-chat.tsx` and `chat-studio.tsx`; `plan-action.tsx` with `CheckoutButton`, Manage plan, and "Included in Pro". (check: `build`; screenshots at 1440 and 390, Free and Pro)
- [x] 8. End to end (2 generations): as Free, Generate 2 ads, and the pill drops by 2. Checkout with 4242 4242 4242 4242, and the pill reads PRO with 200 as the limit; the 4 pill enables; a download is 1536 wide. Then cancel the test subscription so the seed account is Free again. (check: screenshots + `Usage`/`Generation` rows)
- [x] 9. Close-out: Result, What we learned, index, AGENTS.md lines.

## Files

- Create: `lib/entitlements.ts`, `lib/entitlements.test.mjs`, `scripts/check-billing.ts`, `scripts/check-credits.ts`, `components/pricing/checkout-button.tsx` (client), `components/studio/history-notice.tsx`.
- Change: `lib/auth.ts`, `lib/plans.ts`, `lib/data/{usage,chats,edits,renditions,downloads,images,types}.ts`, `lib/actions/{generate,edit,fill}.ts` (cost 1), `app/(app)/(studio)/actions.ts`, `app/(app)/(studio)/page.tsx`, `app/(app)/(studio)/layout.tsx`, `app/(app)/(studio)/c/[chatId]/page.tsx`, `app/(app)/_components/site-header.tsx`, `app/api/ads/[adId]/download/route.ts`, `components/studio/{usage-pill,new-chat,chat-studio}.tsx`, `components/pricing/plan-action.tsx`, `package.json` (scripts, test list), `.env.example`, `docs/data-model.md` (limit from entitlements, history days), `prompts/README.md`.

## Acceptance criteria

- WHEN a Free user presses Upgrade to Pro THE APP SHALL open Clerk's checkout for the `pro` plan, and after paying SHALL treat them as Pro on the next server request.
- WHEN any paid action is saved THE APP SHALL add its cost to this month's `used` in the same transaction as its jobs.
- WHEN `used + cost` would exceed the plan's limit THE APP SHALL save nothing and say "Not enough generations left this month."
- WHEN the same press arrives twice, or five times at once, THE APP SHALL keep one result and charge once.
- WHEN five different presses arrive at once THE APP SHALL accept only as many as fit, and `used` SHALL never exceed the limit.
- WHEN a job fails THE APP SHALL return its cost to the month it was charged, exactly once.
- WHEN a Free user asks for 4 variations, an HD download or a chat older than 30 days THE SERVER SHALL refuse, use the standard size, or show the older-chat notice, respectively, whatever the browser sends.
- WHEN a user opens the studio THE APP SHALL show their plan and generations left.

## Verification

- `npm run lint`, `typecheck`, `npm test`, `build`, `check:db`, `check:credits`, `check:billing`.
- **Proves the principle:** `check:credits` cases (d), (e), (f) and (g): concurrent transactions against one counter row, never past the limit, never charged twice.
- Browser, `next build && next start`: Free and Pro at 1440 and 390; the checkout drawer; the pill and composer before and after; the older-chat notice (a seeded chat's `updatedAt` set back 31 days on a throwaway fixture, not a real chat).
- Prisma Studio: the Free Generate's 2 Generations at cost 1; `UsageMonth.used` up by 2.

## Risks and open questions

- Clerk Billing is a public beta (`@experimental`). SDK versions are pinned already. `CheckoutButton` may not accept our button as a child; if it doesn't, call `clerk.__experimental_checkout` or Clerk's documented equivalent from our own button. I'll stop and ask if neither works.
- Automating the checkout drawer headlessly may not be possible (payment fields in an iframe). If so, step 8's checkout is yours to click once, and I verify the result.
- Cancelling the seed account's test subscription takes effect at period end in Clerk. Step 8 cancels with `endNow` through the Backend API (`cancelSubscriptionItem`) so the account is Free again.
- A running job orphaned by a crash stays charged until lesson 12's sweeper.

## Result

Shipped as planned, with no schema change. Clerk Billing is on for users in the development instance, with a `pro` plan ($19.00 a month) and three features. `lib/entitlements.ts` turns `has()` into limits and flags on every request. Every paid write charges with one conditional UPDATE in the transaction that saves its jobs, and `fail()` refunds once, as before.

Evidence:
- ✅ `lint`, `typecheck`, `npm test` (46), `build` (`check:auth ok: 6 server action(s) and 2 route handler(s)`), `check:db` (all passed, including new size and history cases), `prisma migrate status` (up to date).
- ✅ `check:billing`: billing on; `pro` 1900 USD recurring; features exactly `four_variations, hd_download, full_history`; env id = Clerk's `cplan_3Mrbg1sBWdgHM3zvAv5Shx8rrYs`; default `free_user` has none. A wrong env id → ❌.
- ✅ `check:credits`, 20 cases, 0 generations:
  - (a) the limit edge;
  - (b) over limit writes nothing;
  - (c) double click, and a retry at a full month still finds its chat;
  - (d) 5 copies of one press: one chat, charged 2;
  - (e) 5 different Generates with room for 2: 2 saved, 3 refused, used 10 of 10;
  - (f) 5 Edits with 3 left: 3 saved;
  - (g) 5 fills: one, charged 1;
  - (h) refunds once;
  - (i) refunds to the charged month;
  - (j) the ledger balances after each case;
  - (k) the caps.
- ✅ **The principle, shown by breaking it:** with `charge()` swapped for read-then-write, (e) saved 5 of 5 (ledger 16 against used 10) and (f) saved 5 of 5 (ledger 7 against used 3). Restored from git.
- ✅ End to end (production build, seed account, **2 real generations**; Image Generation quota 10/50 before):
  - Free Generate → pill 10 → 8 at queue time, both jobs succeeded at cost 1, December `used` 2.
  - Free downloads 1080×1350 and 1080².
  - Upgrade → Clerk's drawer (Pro $19.00 per month) → "Pay with test card" → "Payment was successful!" → the pill read "PRO · 198 LEFT", 4 variations enabled, HD downloads 1536×1920 and 1536², pricing "Current plan" + "Manage plan" and "Included in Pro".
  - The Pro item was then cancelled with `end_now` (Backend API). The seed account is back on `free_user`, and the pill read "FREE · 8 LEFT".
  - A throwaway chat dated 31 days ago showed the older-chat notice and was missing from the sidebar; that row was deleted afterwards.
  - Screenshots at 1440 and 390, Free and Pro; `scrollWidth` equals the width.

How it differed from the plan, and why:
- **The pre-check before `confirmUpload` was dropped.** A retry of a press that already paid would fail it at a full month and be refused instead of finding its chat, which breaks invariant 3. `check:credits` (c) now proves the retry case. The cost is one Admin API call for a press the UI already blocks.
- **Charge order.** Generate and Edit charge after the Message and before the jobs, because the jobs' foreign key needs the month's row. The fill charges after its insert. Both are still inside the transaction a repeat rolls back.
- **`npm test` runs with `node --import tsx`**, because `lib/entitlements.ts` imports `lib/plans.ts` (tested modules had no imports before).
- **Other callers needed a limit too.** `check-db.ts` and `check-provider.ts` pass a non-binding limit (they test other things). `try-prompt.ts` uses Free's limit, because a script has no Clerk session.
- **Small UI changes.** `Tag` gained `tagStyles()` so the pill can be a link. The pill uses the small tag size on phones, because "198 LEFT" wrapped the header at 390 px.
- **The checkout needed no card typing**: the development drawer offers "Pay with test card".

Not exercised end to end: a Free browser asking the server for 4 variations (the UI disables it; the action compares against `entitlements.maxVariations`, and `check:credits` (k) checks the caps).

One-pass prompt: "Turn on Clerk Billing (dev) with a $19 `pro` plan and features four_variations, hd_download, full_history; add lib/entitlements.ts from has() and a check:billing that compares Clerk with lib/plans.ts. Charge every paid action with one conditional UPDATE in its queuing transaction, after the row holding the idempotency key, with no 'enough left?' read before it. Prove it with check:credits on the database (edge, repeats, five-at-once races for Generate, Edit and fill, refunds, ledger). Upgrade via CheckoutButton; HD = full-resolution crop; Free history 30 days with a notice; pill 'FREE · 3 left'."

## What we learned

A limit enforced by "read how many are left, then write" passes every test you run one click at a time and fails the first time five arrive together. We watched it save five Generates when only two fit. Moving the rule into the write itself (`UPDATE … WHERE used + cost <= limit`) lets Postgres queue concurrent presses on the row and re-check each one, and putting that write in the same transaction as the idempotency key means a repeat is refused before it can pay. And the friendliest-looking optimization, an early "not enough left" check, turned out to break retries: the database is the only place that knows whether a press is new.
