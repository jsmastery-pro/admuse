# 13 · Profile

Status: done

<!-- review → approved → done, or dropped. Only the user approves. -->

**Request:** "Do profile and any other features specially making more better and using cloudinary vision so it first understands image and creates more specific ads to the objects so user does not have to provide much of info but they just mention a coupleo of things and based on that and prompts already in code, it creates stunning ads for that" — then, with the design attached: "here's profile page, do it like this". The Cloudinary vision part is plan 14.

## Goal

A signed-in user opens their account from the avatar menu and lands on **My Profile**, as drawn: their photo, name, email and join date; their plan with the next billing date and Manage Plan; this month's generations used and left; and their email, password and connected Google account. A left menu leads to **Plan & Billing** (plan, billing date, a month-by-month history) and **Account Settings** (Clerk's own account screens, themed, for name, photo, email, password and Google, plus **Delete account**, which removes every chat, ad and file and then the Clerk account). Sign Out is in the same menu. It works at 390 px.

## Out of scope

- **Notifications.** The bell is drawn but v1 has none: a decorative icon, as on sign-in (plan 04).
- **A gallery of the user's ads** (AGENTS.md: not in v1).
- **Invoices and payment methods in our own UI.** Clerk's Manage plan drawer already shows them.
- **Clerk's `user.deleted` webhook.** Deleting from the Clerk Dashboard (an admin action) still leaves our rows and files. That is a follow-up (lesson 12 or later); see Decisions.
- **Showing the design's "240 CREDITS".** It is sample text; the real pill ("PRO · 198 left") stays.

## Decisions

- **Three sub-pages** *(user's choice)*: `/profile` (the design), `/profile/billing`, `/profile/settings/…`. One shared layout draws the left column, so the menu is on all three.
- **Photos come from Clerk** *(user's choice)*: the small avatar and the big "ADMUSE CREATIVE PROFILE" card both show the user's Clerk photo (`imageUrl`). With no uploaded photo (`hasImage` false), the card shows a **stock Unsplash portrait, marked as a PLACEHOLDER** in `components/profile/photo.ts`, and the small avatar shows Clerk's generated avatar. Host `img.clerk.com` is added to `next.config.ts`.
- **Navbar follows the design** *(user's choice)*: the Profile link leaves the header (Studio and Pricing remain), and the account menu (Clerk's `UserButton`) gets a **Profile** item first, linking to `/profile`. On profile pages no nav link is active, and the account menu shows at every width (there's no sidebar).
- **Edit Profile, the avatar's pencil and Change (password)** go to Clerk's screens at `/profile/settings` and `/profile/settings/security`. We never copy name, email or photo into our database (AGENTS.md: Clerk owns identity).
- **"Remaining generations" shows a number, not ∞.** Both plans have a limit, so ∞ would claim something untrue (AGENTS.md: never invent). Its icon is lucide `Gauge` instead of `Infinity`.
- **The billing date by plan:** Pro shows "Next billing date" from Clerk (`billing.getUserBillingSubscription(userId).nextPayment.date`). A cancelled Pro shows "Pro until" with the item's `periodEnd`. Free shows "Generations reset" with the 1st of next month (UTC; the limit's calendar month). The yellow button is **Manage Plan** on Pro (Clerk's subscription drawer) and **Upgrade to Pro** on Free (Clerk's checkout), the same components as Pricing.
- **Monthly history** on Plan & Billing: the last 12 months with any activity, each with generations used (from `UsageMonth`) and chats started (from `Chat.createdAt`). No limit column: we don't store which plan a past month was on, and inventing one would be a guess.
- **Delete account: our own button purges first, then deletes the Clerk user** (default, **flagged**: it changes `docs/data-model.md` §6, which planned Clerk's `user.deleted` webhook). Our server action runs §6's same tombstone-then-purge directly. Why change it:
  - The webhook needs a public URL, a signing secret, a proxy exception and a `check:auth` exception, and Clerk forwarding to test locally.
  - Purging first means a failure leaves the user signed in and able to press Delete again. With the webhook, a failure happens after their Clerk account is already gone.

  Clerk's own "Delete account" in its Security screen is hidden, so there's one path. Rejected: the webhook now (more setup for a path only an admin uses in v1).
- **Delete is refused while Pro is active** ("Cancel Pro in Manage plan first; your data stays until then"). Clerk's docs don't say what deleting a paying user does to their subscription. Refusing means a deleted account can never keep being billed. Also refused while any job is queued or running ("Wait for your ads to finish"), so no Cloudinary file appears after the purge (§6 step 2, without the sweeper).
- **Confirmation:** type `DELETE` in an input, then press the red button. No browser `confirm()` dialog.
- **Look:** the design's values map to existing tokens (below). NavItem gets a `size` prop (the design's rows are taller than NavItem's 32 px). Per AGENTS.md, a class can't override a component's own utility, so it's a prop.

## Context

- Read: `AGENTS.md`; `components/ui/{app-header,nav-item,avatar,corner-frame,glow,barcode,tag,button}.tsx`; `components/auth/{appearance.ts,parts.tsx}`; `app/(app)/{layout.tsx,_components/site-header.tsx,_components/account-menu.tsx}`; `app/(app)/(studio)/layout.tsx`; `app/pricing/page.tsx`; `components/pricing/*`; `lib/{auth,entitlements,plans}.ts`; `lib/data/usage.ts`; `prisma/schema.prisma`; `docs/data-model.md` §2, §6, §7; `proxy.ts`; `next.config.ts`.
- Clerk: `@clerk/backend` 3.33.1 `BillingApi.getUserBillingSubscription(userId)` → `BillingSubscription { status, nextPayment: { date } | null, subscriptionItems[{ plan, periodEnd, canceledAt }] }` (read from `node_modules/@clerk/backend/dist/api/`). Dev instance config (`clerk config pull`): password on, Google enabled, first name required.
- Skills at build: `clerk-nextjs-patterns` (`currentUser()`, `<UserProfile routing="path">` under a catch-all, `UserButton.MenuItems` / `UserButton.Link`, `SignOutButton`), `clerk-billing`, `clerk-backend-api` (`users.deleteUser`, `POST /v1/users` for a throwaway test user), `cloudinary-docs` (Admin API `delete_resources`, `delete_resources_by_prefix`), `prisma-client-api`.
- Builds on plans 03/04 (identity, account menu, appearance), 05 (data model, `deletedAt`, cascades), 11 and 12 (plan catalogue, entitlements, Checkout and Manage plan buttons).

## Design

- **Principle:** *one owner per fact, read where it lives.* Name, email, photo and sign-in methods are read from Clerk on each request; the plan and billing date come from Clerk Billing; usage comes from our `UsageMonth`. The page joins them at render time and stores nothing new. For Delete: *tombstone, then purge, then forget the identity.* Each step can be repeated, and the identity goes last, so a crash leaves a state the user can finish.
- **Data:** no migration. It uses `User.deletedAt` (plan 05) and the existing cascades from `User`. New reads: `UsageMonth WHERE userId ORDER BY month DESC LIMIT 12`, and chats per month via tagged `$queryRaw` (`date_trunc('month', "createdAt" AT TIME ZONE 'UTC')`, `WHERE "userId" = ${userId}`).
- **Layout** (`app/(app)/profile/layout.tsx`): the studio's fixed window height (`xl:h-dvh`) moves from `app/(app)/layout.tsx` into `(studio)/layout.tsx`, so profile pages scroll like Pricing.
  ```
  [ header: logo · STUDIO · PRICING ·········· usage pill · bell · avatar ▾ ]
  ┌ CornerFrame ───────┐  ┌ CornerFrame ────────────────────────────────┐
  │ [portrait card]    │  │ MY PROFILE (h1) · subtitle  glow, barcode ↕ │
  │  ADMUSE / CREATIVE │  │ [avatar✎] Name · email · 📅 Member since    │
  │  / PROFILE  ▮▮logo │  │                            [✎ Edit Profile] │
  │ (Profile)  yellow  │  │ ┌ plan panel ─────────────────────────────┐ │
  │ (Plan & Billing)   │  │ │ ⚡PRO / Your current plan │ 📅 Next billing│ │
  │ (Account Settings) │  │ │ date / Oct 27, 2027 │ [Manage Plan →]   │ │
  │                    │  │ └─────────────────────────────────────────┘ │
  │ (Sign Out)         │  │ ┌ usage ─ Usage · 428 used · 172 left ────┐ │
  │ ▮▮▮ barcode        │  │ ACCOUNT (h2) ┌ Email / Password [Change] /│ │
  └────────────────────┘  │              │ Connected [G Google]       │ │
                          └─────────────────────────────────────────────┘
  ```
  Token map:
  - Page: background `cream`, `ink` type.
  - Frames: `CornerFrame size="lg"`. Panels: `rounded-panel border border-line`. Dividers: `border-line` (vertical from `md`, horizontal below).
  - Text: h1 "My Profile" `font-display text-h1 md:text-display font-bold`; name `font-display text-h2`; "Account" `font-display text-h2`; labels `text-sm text-ink-muted`; values `text-md`; the date `font-display text-lg font-bold`.
  - Plan tag: `Tag tone="mint" icon={Zap}`.
  - Buttons: Manage Plan / Upgrade is `Button variant="action"` plus an arrow; Edit Profile is `variant="secondary"` plus `Pencil`; Change is a secondary `size="sm"`.
  - Google: a `rounded-full border border-line-soft` pill with `/brands/google.svg` (already in the repo).
  - Avatar: `rounded-media`, 124 px, with a pencil badge (`rounded-full border border-line bg-cream`). Card photo: `rounded-media` with the overlay text `font-display uppercase text-cream` and the logo mark.
  - Glow: `Glow tone="mint"`. Barcodes: vertical at the top right, horizontal at the bottom left.
  - Icons (lucide): `UserRound`, `CreditCard`, `SlidersHorizontal`, `LogOut`, `CalendarDays`, `Pencil`, `Layers`, `Gauge`, `Mail`, `Lock`, `Link`, `Zap`, `ArrowRight`.
  - The thin decorative arc behind the glow is left out (no token; it adds no meaning). Listed as a difference.
  - **Proposed tokens:** none.
- **Phones (390 px):** the left column becomes a row of menu pills that scrolls sideways inside itself (Profile, Plan & Billing, Account Settings, Sign Out). The portrait card is hidden below `lg`, as Pricing's photo is. Identity stacks: the avatar sits beside the name, and Edit Profile goes full width below. Each panel's three parts stack with horizontal dividers. Account rows stack the label over the value.
- **Flow, `/profile`** (Server Components; each request read sits behind Suspense with a skeleton and `InlineError`):
  1. `requireUserId()` → `getEntitlements()` (claims, no network).
  2. **[network call]** `currentUser()` (Clerk Backend API): name, email, `imageUrl`, `hasImage`, `createdAt`, `passwordEnabled`, `externalAccounts`.
  3. **[network call]** on Pro only: `clerkClient().billing.getUserBillingSubscription(userId)`, wrapped in our 8 s timeout (invariant 10), validated with zod (invariant 9). If it fails: "Billing date unavailable"; the rest of the page still renders.
  4. `getUsage(userId, entitlements)` (database, plan 12).
- **Flow, Delete account** (server action `deleteAccount({ confirm: "DELETE" })`, in `app/(app)/profile/actions.ts`):
  1. `requireUserId()` → zod (`confirm` must equal `"DELETE"`) → `getEntitlements()`: Pro → refuse.
  2. **[transaction]** `tombstoneUser(userId)`: refuse if any `Generation` is `queued`/`running`; otherwise upsert `User` and set `deletedAt` (if not set yet). Every write already refuses a tombstoned user (`account_deleted`).
  3. **[database]** List what to delete: every `Asset.publicId`, plus `generations/<id>` for every `Generation`. A failed job may have left a file.
  4. **[network call]** Cloudinary Admin API: `delete_resources_by_prefix("users/<userId>/")` for `authenticated` (uploads, including never-sent ones), then `delete_resources(ids)` in batches of 100 for `authenticated` and for `upload` (a result whose rename failed stays `upload`). Each call has a timeout. Deleting a file that's already gone is not an error, so repeating is safe.
  5. **[transaction]** Delete the `User` row; the foreign keys cascade to Chat, Message, Asset, Generation and UsageMonth.
  6. **[network call]** `clerkClient().users.deleteUser(userId)`; a 404 counts as done.
  7. The browser calls `signOut({ redirectUrl: "/sign-up" })`.
- **Invariants:**
  1. Ownership: every read and delete filters by the caller's `userId`; the Cloudinary prefix is built from it, never from input.
  2. Credits: no change; there are no live jobs at delete time, so no refunds are pending.
  4. Status moves forward only: untouched (refused while jobs are live).
  5. No transaction across a network call: the steps alternate.
  9. Validate at every boundary: zod on the action's input and on Clerk's billing answer.
  10. Timeouts: every Clerk and Cloudinary call.
- **Failure modes:**
  - Clerk `currentUser()` fails: the identity part shows `InlineError`; plan and usage still show.
  - Billing read fails: "unavailable" in place of the date.
  - Delete step 2 refused (live jobs or Pro): a message; nothing changed.
  - The server dies after step 2: the user is tombstoned (writes refused), still signed in; the Settings page shows "Deletion in progress. Press Delete to finish." Pressing it resumes at step 3.
  - Step 4 fails part-way: the action returns an error; the user is still tombstoned; a retry deletes what's left.
  - Step 5 fails: the files are gone but the rows remain and the user is tombstoned; a retry finishes it.
  - Step 6 fails after step 5: the data is gone but the Clerk user remains. Signing in shows an empty account (the `User` row is recreated on the next write). The action reports it, and pressing Delete again retries step 6. Logged.
- **Trade-offs:**
  - *Our button purges directly* vs *Clerk's webhook* (§6): chosen for a simpler local setup and a safer failure order. The cost: Dashboard deletions aren't caught until a webhook exists.
  - *Read identity from Clerk per request* vs *cache it*: one Backend API call per profile view, in exchange for never holding a stale or private copy.

## Cost

0 generations. Clerk's billing reads are free. Cloudinary deletes are Admin API calls (free on this plan, within 500 per hour).

## Steps

- [x] 1. Header: remove the Profile link; the account menu gets a **Profile** item (`UserButton.MenuItems` → `UserButton.Link`); `active` becomes optional; move `xl:h-dvh` into the studio layout. (check: lint, typecheck; studio still fills the window at 1440; the menu shows Profile.)
- [x] 2. `NavItem` `size` prop; `components/profile/` (left column, identity, plan panel, usage panel, account panel, skeletons, placeholder photo); `app/(app)/profile/{layout,page}.tsx`; `img.clerk.com` in `next.config.ts`. (check: build; `/profile` at 1440 and 390 against the design, Free and Pro.)
- [x] 3. `lib/clerk/billing.ts`: the subscription read with a timeout and zod; next billing date, "Pro until" and Free reset date as pure functions with `node --test` cases. (check: `npm test`.)
- [x] 4. `/profile/billing`: plan panel plus monthly history (`lib/data/history.ts`, scoped by `userId`). (check: `check:db` case: another user's months never appear; screenshots.)
- [x] 5. `/profile/settings/[[...rest]]`: Clerk `<UserProfile routing="path" path="/profile/settings">` themed from `appearance.ts`, Clerk's own delete section hidden. (check: name edit and the security page render at 1440/390; nothing over-wide.)
- [x] 6. Delete account: `lib/data/account.ts` (`tombstoneUser`, `listUserFiles`, `purgeUser`), `lib/cloudinary/delete.ts`, the action and the confirm form. `scripts/check-delete.ts` (`npm run check:delete`). (check: below.)
- [x] 7. End to end and close-out: seed account (Free) and a test Pro via the test card, then cancel it as in plan 12; delete a throwaway user through the UI. Then `docs/data-model.md` §6/§7, `prompts/README.md`, and the AGENTS.md proposals.

## Files

- Create:
  - `app/(app)/profile/{layout,page,actions}.tsx|ts`, `app/(app)/profile/billing/page.tsx`, `app/(app)/profile/settings/[[...rest]]/page.tsx`
  - `components/profile/*`
  - `lib/clerk/billing.ts` (+ test), `lib/data/{history,account}.ts`, `lib/cloudinary/delete.ts`
  - `scripts/check-delete.ts`
- Change:
  - `components/ui/{app-header,nav-item}.tsx`, `app/(app)/_components/{site-header,account-menu}.tsx`, `components/auth/appearance.ts`
  - `app/(app)/layout.tsx`, `app/(app)/(studio)/layout.tsx`, `next.config.ts`
  - `package.json` (`check:delete`, test list), `docs/data-model.md`, `prompts/README.md`

## Acceptance criteria

- WHEN a signed-in user opens the account menu, THE APP SHALL show a Profile item that opens `/profile`; the header SHALL have no Profile link.
- WHEN `/profile` loads, THE APP SHALL show the user's Clerk photo, name, email and join month, their plan, the next billing date (Pro) or reset date (Free), generations used and left this month, and their email, password state and connected accounts, all read on the server for that request.
- WHEN the user has no Clerk photo, THE CARD SHALL show the placeholder portrait.
- WHEN a Free user presses Upgrade to Pro, THE APP SHALL open Clerk's checkout; WHEN a Pro user presses Manage Plan, Clerk's subscription drawer.
- WHEN a user types DELETE and confirms with no live jobs and no active Pro, THE APP SHALL delete their Cloudinary files, then their rows, then their Clerk user, and sign them out.
- WHEN deletion stops part-way, THE USER SHALL stay tombstoned (no new paid work) and pressing Delete again SHALL finish it.
- WHEN a user is on Pro or has a job running, THE APP SHALL refuse to delete and say why, changing nothing.

## Verification

- `npm run lint`, `npm run typecheck`, `npm test`, `npm run build` (with `check:auth`: the new action starts with `requireUserId()`), `npm run check:db`, `npx prisma migrate status` (unchanged).
- `npm run check:delete`, against a throwaway Clerk user created by the script (`+clerk_test` email). The seed account is never touched.
  - A tiny upload under `users/<id>/uploads/`, a chat whose job is failed in the database (no generation spent), and a stray `generations/<id>` file.
  - Delete refused while a job is `queued`. Refused on Pro (simulated entitlements).
  - **The principle:** a run made to stop right after the tombstone. A Generate is then refused with `account_deleted`. A second run finishes: Cloudinary answers 404 for every file, no rows remain, and Clerk answers 404 for the user.
  - Another user's rows and files are untouched.
- Browser (production build, sign-in tickets): `/profile`, `/profile/billing` and `/profile/settings` at 1440 and 390 px, Free and Pro, compared with the design, with differences listed. `scrollWidth` equals the width. Then delete a throwaway user through the UI.

## Risks and open questions

- **Clerk deleting a Pro user** isn't documented; refusing on Pro avoids it.
- **Clerk's UserProfile layout at 390 px** inside our frame may need appearance tweaks (Clerk caps widths; AGENTS.md gotchas).
- **Hiding Clerk's delete section** depends on an appearance element key; if none is stable, turn off "users can delete their accounts" in the Clerk instance settings instead (a settings change, done with a `--dry-run` first).
- **Dashboard deletions** stay uncaught until the webhook follow-up.

## Result

Shipped:
- `/profile` drawn from the design, plus `/profile/billing` (plan panel, usage, monthly history) and `/profile/settings/…` (Clerk's `UserProfile` with path routing, themed, its delete section hidden, plus our Delete account).
- Profile left the navbar for the account menu.
- Delete account runs tombstone → files → rows → Clerk user from `lib/account/delete.ts`.

How it differed from the plan, and why:
- **`lib/plan-dates.ts`** instead of `lib/clerk/billing.ts`. The date logic is pure (tested with `node --test`); the Clerk reads are in `lib/clerk/profile.ts`.
- **`lib/account/delete.ts`** holds the steps, so the action and `check:delete` run the same code. The script passes the Clerk deletion in, because `@clerk/nextjs`'s `clerkClient()` needs a request.
- **No `FOR UPDATE` in the tombstone.** A Generate committing at the same moment can still add jobs, but `claim()` already refuses tombstoned users, so they never start and the purge removes them. I wrote this down instead of adding a lock.
- **Clerk's `signOut()` hangs** once the user is deleted (seen in the first UI run: "Deleting…" forever). The form gives it 3 s, then does a full page load to `/sign-up`.
- **New design-system values:** token `--text-stat` (36 px: the name, "Usage", "Account" and the numbers); Button sizes `lg` (48 px) and `field` (36 px) and variant `danger`; NavItem `size="lg"` and `onClick`; Logo `tone="cream"`; `DecorativeBell` exported from the header.
- **Placeholder portrait:** Unsplash `photo-1758749241143-c8cc483d27ac` (teal backdrop), checked by eye.

Differences from the design that remain: nav labels are "Chat Studio / Pricing" with the studio's icons (the studio design's), not "Studio / Pricing" with box and tag. No chevron beside the header avatar (Clerk's trigger). No thin arc behind the glow. ∞ became a number ("Remaining of 10").

Verified:
- lint, typecheck, `npm test` (51), build (`check:auth`: 7 actions, 2 routes), `check:db` (all, including two new month-history cases), and `check:delete` (11 ✅ against a throwaway Clerk user: refused on Pro and with queued jobs; after a crash at the tombstone a Generate is refused; a second press deletes the sent photo, the unsent photo and a stray `upload` result, every row and the Clerk user; a repeat succeeds; a bystander is untouched).
- Browser, production build: `/profile`, `/profile/billing` and `/profile/settings` at 1440 and 390 px, with no sideways scroll. The seed account was upgraded with Clerk's saved test card from the profile's Upgrade button: the page showed "Next billing date Jan 2, 2027", Manage Plan opened Clerk's subscription drawer, then the test subscription was ended through the API. A throwaway user deleted through the UI landed on `/sign-up`, and Clerk answered 404. The account menu shows Profile, Manage account, Sign out.

One prompt that would have done this in one pass: *"Plan 13: build /profile from the attached design, plus /profile/billing (plan, Clerk's next billing date, monthly history from UsageMonth and Chat) and /profile/settings (Clerk UserProfile, path routing inside Suspense, its delete section hidden). Profile moves to the UserButton menu. Delete account = our button: refuse on Pro or live jobs, tombstone, delete Cloudinary by prefix and ids (authenticated and upload), delete the User row, then the Clerk user; don't await Clerk's signOut afterwards. Prove it with check:delete on a throwaway Clerk user. 0 generations."*

## What we learned

Order destructive steps so the identity goes last: purging our data before deleting the Clerk user means every failure leaves someone who can still sign in and press Delete again. A tombstone turns "half-deleted" into a safe, named state. And reading identity from its owner on every request (Clerk for name, email and photo; Clerk Billing for the date; our table for usage) let the page show three sources without copying any of them.
