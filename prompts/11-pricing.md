# 11 · Pricing page

Status: done

<!-- review → approved → done, or dropped. Only the user approves. -->

**Request:** "Build the pricing page from the attached design using our design system components. Show the Free plan with 10 generations a month and 2 variations, and Pro at $19 a month with 200 generations, 4 variations, HD downloads and full chat history. Keep the plan details in one place so billing can use them later, make it work on phones, and don't connect payments yet."

## Goal

Anyone, signed in or not, opens `/pricing` and sees two plan cards beside a "Choose your plan" intro and a product photo, as drawn. Free is $0 a month for 10 generations and 2 variations per prompt. Pro is $19 a month for 200 generations, 4 variations, HD downloads and full chat history. Every number on the page, and the limits the studio already enforces, come from one module, `lib/plans.ts`, which billing will read later. Signed out, both buttons lead to sign-up. Signed in, Free says "Current plan" and Upgrade to Pro is disabled with "Pro checkout opens soon." The page works from 390 px up.

## Out of scope

- Clerk Billing: enabling it, creating plans and features in Clerk, `<PricingTable />`, checkout, webhooks.
- `lib/entitlements.ts` and `has()`. Everyone is on Free until billing exists, which is already how the app behaves.
- Enforcing Pro features (4 variations, HD downloads, full history) and defining Free's history limit.
- The Profile page (the header link still 404s).

## Decisions

- **Pro is 200 generations, not the design's 1,000,** because the request and AGENTS.md (Cost safety) both say 200.
- **Only true bullets (user's choice).** The design's "Priority generation" and "Advanced AI editing & transforms" don't exist, so they're dropped. AGENTS.md says never invent claims.
  - Free: **10** generations / month · **2** variations per prompt · Edit, background and remove · Downloads in 1:1, 4:5 and 16:9 · Recent chat history.
  - Pro: **200** generations / month · **4** variations per prompt · HD downloads · Full chat history.
- **Buttons are honest by session (user's choice).** Signed out: "Get Started" → `/sign-up`; "Upgrade to Pro" → `/sign-up?redirect_url=/pricing`, so they come back here. Sign-up already follows `redirect_url` through `safeReturnPath()`. Signed in: the Free card shows "Current plan" as a non-interactive outline pill. "Upgrade to Pro" is a disabled yellow button with the status text "Pro checkout opens soon." under it. This follows the chat convention of status as text.
- **Photo: an Unsplash placeholder (user's choice).** It's a perfume bottle with white flowers on a light background, marked PLACEHOLDER in `components/pricing/photo.ts` like `components/auth/photos.ts`. The host is already allowed in `next.config.ts`. It's picked in step 1, and its URL must return 200 and be checked by eye.
- **Plans live in `lib/plans.ts` as numbers and flags, not sentences.** The bullets are built from those numbers, so the page can't say 10 while the studio enforces something else. Display copy (name, blurb) sits next to them.
- **`FREE_PLAN_PLACEHOLDER` goes away.** `lib/data/usage.ts` reads `PLANS.free` instead, so the usage pill and Generate's variation cap use the same numbers as the page. Behaviour doesn't change (still 10 and 2).
- **Keep our header, not the design's header.** The design's header shows STUDIO/PRICING with an ink active pill, a "240 CREDITS" pill, a bell and an avatar. Ours is the design-system source of truth: signed in, it's Chat Studio/Pricing/Profile with the mint active pill and "N generations left". Signed out, it's the public header (Studio, Pricing, bell). These differences are listed in Verification.
- **The page sits at `app/pricing/`, outside the `(app)` and `(auth)` groups.** `(app)`'s layout fixes the height to the window from 1280 px, which is right for the studio and wrong for a scrolling page, and it mounts `ForgetOnClose` for everyone. Pricing mounts `ForgetOnClose` only inside the signed-in branch.
- **`SiteHeader` gets an `accountMenu` prop** (`"below-xl"`, the default, or `"always"`). The studio shows the account menu in its sidebar from 1280 px. Pricing has no sidebar, so its header must show the menu at every width.
- **No new tokens.** Every value maps to an existing token (see Design → Look).

## Context

- Read: `AGENTS.md`, `proxy.ts` (`/pricing` is already public), `lib/auth.ts`, `lib/data/usage.ts`, `lib/data/types.ts` (`Usage`), `lib/data/chats.ts` (variations checked 1–4), `components/ui/{app-header,button,tag,panel,corner-frame,glow,barcode,styles}.tsx`, `components/studio/usage-pill.tsx`, `components/auth/{auth-shell,photos,forget-on-close,navigate,parts}.tsx`, `app/(app)/layout.tsx`, `app/(app)/_components/site-header.tsx`, `app/(auth)/layout.tsx`, `app/globals.css`, `scripts/check-auth.mjs`, `docs/data-model.md` (plans are Clerk's; limits are passed in at charge time).
- Skill: `clerk-billing`. Plans and features will be created in Clerk with slugs `free`/`pro` and `four_variations`/`hd_download`/`full_history` (AGENTS.md). `lib/plans.ts` keeps the same keys, so `lib/entitlements.ts` can later map `has()` to these numbers. Enabling billing auto-creates a `free_user` plan; the billing plan will decide whether to rename it.
- Builds on: plan 01 (tokens, components), 03/04 (public header, sign-up `redirect_url`), 05 (`getUsage`), 07 (variation cap).

## Design

- **Principle:** single source of truth. The plan catalogue lives in one module, and everything that shows or enforces a plan (pricing cards, usage pill, Generate's cap, later `lib/entitlements.ts`) reads it. Copy is derived from numbers so it can't drift.
- **Data:** no tables, no migration. `lib/plans.ts`:

  ```ts
  export const PLANS = {
    free: { name: "Free", priceUsd: 0, blurb: "Try AdMuse and create stunning ads.",
            generationsPerMonth: 10, maxVariations: 2, hdDownload: false, fullHistory: false },
    pro:  { name: "Pro", priceUsd: 19, blurb: "Unlock the full power of AdMuse for creators and businesses.",
            generationsPerMonth: 200, maxVariations: 4, hdDownload: true, fullHistory: true },
  } as const satisfies Record<PlanKey, Plan>;
  export function planLines(plan: Plan): PlanLine[]   // [{ strong: "10", rest: " generations / month" }, …]
  ```

  `planLines` builds the bullets: generations, variations, then for Free "Edit, background and remove", "Downloads in 1:1, 4:5 and 16:9", "Recent chat history", and for Pro "HD downloads", "Full chat history".
- **Flow:** `GET /pricing` → proxy lets it through (allow-list) → the page renders a static shell (intro, photo, card bodies from `PLANS`) → two Suspense holes read the session with Clerk's `auth()`. This is not `requireUserId()`, because this page is public:
  1. the header: signed in, `SiteHeader active="pricing" accountMenu="always"` plus `ForgetOnClose`; signed out, `AppHeader variant="public" active="pricing"`. The fallback is the public header.
  2. each card's button: signed in or signed out as in Decisions. The fallback is a sand pill of the same size.

  No [transaction], no [network call] beyond Clerk's session read and, signed in, the existing usage read.
- **Invariants:** 1 (ownership) holds: the only user data read is `getUsage(userId)` through the existing `SiteHeader`, behind `requireUserId()`. 9 (validation) has no new input. No credits, jobs or assets are touched. The rule "`requireUserId()` first in every page" has the one exception it already allows: a public page on the proxy allow-list. `check:auth` covers actions and handlers, and this plan adds none.
- **Failure modes:** Clerk unreachable → `auth()` throws inside a Suspense hole → wrapped in `InlineError`, the header falls back to the public header and the buttons to sign-up links, so the plans still show. Usage read fails → the existing `InlineError` ("Usage unavailable."). Photo URL breaks → `next/image` shows the sand box behind it, and the cards are unaffected.
- **Trade-offs:** chosen: our own cards fed by `lib/plans.ts`. Rejected: Clerk's `<PricingTable />` now. It needs billing enabled and plans in Clerk (out of scope), and it can't match the design. Cost: the $19 price will exist in two places once billing is on (here and in Clerk). The billing plan either reads the price from Clerk's plan list or adds a check that fails when they differ. Limits stay ours either way, because Clerk has no field for "200 generations".

### Look (desktop 1440 px)

Header as today (see Decisions), then `main` with `mt-12` and `lg:mx-8`, like `AuthShell`.

- **Outer frame:** `CornerFrame size="lg"` around a 3-column grid (`lg:grid-cols-[minmax(0,26rem)_1fr_1fr]`, `gap-6`), with about 48 px of padding inside the brackets (`p-6 lg:px-12 lg:py-12`).
- **Intro column:**
  - `Tag tone="mint" size="lg"` reading "PRICING" with a trailing `ArrowRight` (size-5).
  - `h1` "Choose your plan" in two lines ("Choose" / "your plan"): `font-display text-hero font-bold uppercase tracking-display`, `mt-8`.
  - Subtitle "Generate, edit, and create high-impact product ads with AI.": `text-lg`, `max-w-72`, `mt-6`.
  - Below it, the photo in `CornerFrame size="lg"`, square, `rounded-media` and `object-contain` on cream. A teal `Glow` streak sits above its right edge, rotated about 35°.
- **Plan card (×2):** `article` with `rounded-media border border-line px-8 py-10 xl:px-11`, `flex flex-col`, heading `h2`.
  - Plan tag `Tag tone="mint" size="lg"` ("FREE" / "PRO").
  - Price row `mt-6`: "$0" / "$19" in `font-display text-hero font-bold`, then "/ month" in `text-lg`, baseline-aligned.
  - Blurb `text-lg mt-6 max-w-80`.
  - Divider `border-t border-line-soft my-8`.
  - Bullets: a `ul` with `space-y-4 text-lg`. Each item is a lucide `Check` (size-6, stroke 2.5) followed by text whose number is `font-semibold`.
  - Button pinned to the bottom (`mt-auto pt-10`), full width, `size="xl"`. Free uses `secondary`, label "Get Started". Pro uses `action` (yellow), label "Upgrade to Pro", with `ArrowRight` at the right edge (`justify-between`, with a spacer on the left so the label stays centred).
  - The Pro card is `relative overflow-hidden` and has a mint-to-teal `Glow` diagonally in its top-right corner.
- **Footer row** below the frame, `mt-6`: `Barcode value="ADMUSE-PRICING-2026" size="h-6 w-40"` on the left. On the right, "ADMUSE / PRICING" in `font-display text-sm uppercase tracking-label text-ink-muted`, then three `size-3 rounded-check bg-ink-muted` squares.

### Phone and tablet (derived; the design is desktop only)

- **Below `md` (390 px):** one column in this order: intro, Free, Pro. The headline is `text-hero-sm` (48 px). The photo is hidden below `md`, so the plans come first on a small screen. Corner brackets use `size="sm"`, card padding is `px-6 py-8`, and prices are `text-h1` (48 px). The footer keeps the barcode and drops the squares.
- **`md` to `lg`:** the intro spans the full width with the photo beside the text, and the two cards sit side by side below it.
- **From `lg`:** three columns, as drawn.
- Check that `scrollWidth` equals the viewport width at 390 px.

## Cost

0 generations. The page calls no paid API. Real budget for testing: 0.

## Steps

- [x] 1. `lib/plans.ts` with `PLANS`, `PlanKey`, `Plan` and `planLines()`; `lib/plans.test.mjs` (Pro's numbers are at least Free's, both `maxVariations` are within 1–4 as `createChat` allows, and the lines read "10 generations / month" and so on), added to `npm test`. Pick the placeholder photo in `components/pricing/photo.ts`. (check: `npm test`; `curl -sI` on the photo URL → 200; look at it)
- [x] 2. `lib/data/usage.ts` reads `PLANS.free` and drops `FREE_PLAN_PLACEHOLDER`. (check: `npm run typecheck`; `grep -r FREE_PLAN_PLACEHOLDER` finds nothing; the studio pill still says 10)
- [x] 3. `SiteHeader` `accountMenu` prop. (check: studio unchanged at 1440; the menu is visible on a page that passes `"always"`)
- [x] 4. `components/pricing/` (`plan-card.tsx`, `plan-action.tsx`, `pricing-header.tsx`) and `app/pricing/page.tsx` with metadata "Pricing · AdMuse". (check: `npm run build`; `curl -s /pricing` signed out → 200 with "$19" and "200")
- [x] 5. Screenshots at 1440 and 390, signed out and signed in (sign-in ticket); compare with the design, fix, repeat. (check: the list of differences below is all that's left)
- [x] 6. Close-out: Result, What we learned, index, proposed AGENTS.md lines.

## Files

- Create: `lib/plans.ts`, `lib/plans.test.mjs`, `components/pricing/plan-card.tsx`, `components/pricing/plan-action.tsx`, `components/pricing/pricing-header.tsx`, `components/pricing/photo.ts`, `components/pricing/viewer.ts`, `app/pricing/page.tsx`.
- Change: `lib/data/usage.ts` (read `PLANS.free`), `app/(app)/(studio)/actions.ts` (Generate's cap reads `PLANS.free`), `app/(app)/_components/site-header.tsx` (`accountMenu` prop), `package.json` (`test` script), `prompts/README.md`.

## Acceptance criteria

- WHEN anyone opens `/pricing` THE APP SHALL show Free at $0/month with 10 generations and 2 variations, and Pro at $19/month with 200 generations, 4 variations, HD downloads and full chat history, without a redirect.
- WHEN a signed-out visitor presses Get Started THE APP SHALL open `/sign-up`; WHEN they press Upgrade to Pro THE APP SHALL open `/sign-up?redirect_url=/pricing`.
- WHEN a signed-in user opens `/pricing` THE APP SHALL show their usage pill and account menu at every width, "Current plan" on Free, and a disabled Upgrade to Pro with "Pro checkout opens soon."
- WHEN a plan number changes in `lib/plans.ts` THE APP SHALL show it on the pricing page and enforce it in the studio with no other edit.
- WHEN the viewport is 390 px wide THE APP SHALL show every plan line with no horizontal scroll.

## Verification

- `npm run lint`, `npm run typecheck`, `npm test`, `npm run build` (runs `check:auth`).
- Signed out, production build: `curl -sI /pricing` → 200, no `location`; `/` still → 307 to sign-in.
- Playwright: 1440 and 390, signed out and signed in; `scrollWidth === 390`; Tab through the buttons and check the focus ring shows.
- **Proves the principle:** temporarily change `PLANS.free.generationsPerMonth` to 12, then check that the pricing card and the studio usage pill both say 12. Revert.
- Differences from the design to confirm, kept on purpose: header (ours), 200 not 1,000, Pro's invented bullets dropped, placeholder photo.

## Risks and open questions

- Free's "Recent chat history" isn't enforced, and its limit isn't defined. Today Free sees all history. The billing plan must define it (or the line changes) before Pro launches.
- "HD downloads" for Pro means downloads aren't HD on Free, but today everyone gets the same 2K download. That's fine while everyone is Free, but it must be enforced when billing turns Pro on.
- The $19 lives in code until billing; see Trade-offs.

## Result

Shipped as planned. `/pricing` is public and a partial prerender: the intro, photo and both cards are static HTML built from `lib/plans.ts`, and only the header and the two buttons stream in after the session read. `lib/plans.ts` is the one plan catalogue. The pricing bullets, the usage pill and Generate's variation cap all read it, and `FREE_PLAN_PLACEHOLDER` is gone.

Evidence (production build on port 3100, headless Chrome):
- ✅ `lint`, `typecheck`, `npm test` (41 pass, 5 new in `lib/plans.test.mjs`), `build` (`check:auth ok: 6 server action(s) and 2 route handler(s)`).
- ✅ Signed out: `/pricing` → 200 with no `location`, "$19", "200", "10", Get Started → `/sign-up`, Upgrade → `/sign-up?redirect_url=%2Fpricing`; `/` → 307 to sign-in.
- ✅ Signed in (seed account, sign-in ticket): links Chat Studio/Pricing/Profile, the pill "3 generations left", the account menu at 1440 and 390, "Current plan" + "You're on Free.", Upgrade to Pro `[disabled]` + "Pro checkout opens soon."
- ✅ 1440 and 390, both sessions: `scrollWidth` equals the width.
- ✅ **The principle:** with only `PLANS.free.generationsPerMonth` set to 12, `/pricing` read "12 generations / month" and the pill on `/pricing` and `/` read "5 generations left this month, of 12". Reverted.
- Not checked separately: keyboard focus on the buttons. They use the shared `buttonStyles` focus ring.

How it differed from the plan, and why:
- `app/(app)/(studio)/actions.ts` also used the placeholder for Generate's cap. It now reads `PLANS.free`. The plan's Decisions named this file's job but its Files list missed the file.
- `components/pricing/viewer.ts` was added: `auth()` in a `try` with `unstable_rethrow`, so a Clerk failure shows the signed-out view (as the plan's Failure modes say) without swallowing Next's own signals. It replaces the plan's `InlineError`, which would have shown an error line instead of a header.
- Headline: at 80 px "YOUR PLAN" is about 465 px wide, too wide for a third of the frame, and wrapped to three lines. It is 64 px (`text-display`) from 1024 px up, 80 px from 768 to 1023, 48 px on phones, and always two lines.
- The corner brackets stay `lg` on phones. `CornerFrame` has one size per element, and 32 px arms looked fine at 390.
- Signed in, Free gets "You're on Free." under its pill, so both cards' buttons line up with Pro's status line.
- Photo: Unsplash `photo-1615108395437-df128ad79e80`, a clear glass bottle with a mint ribbon among cream flowers, unbranded. The repo's seeded perfume shows a brand label and was rejected.

Remaining differences from the design, kept on purpose: our header (mint active pill, "N generations left", Profile link), 200 not 1,000, the invented bullets dropped, a rectangular placeholder photo where the design has a cut-out bottle breaking its brackets, and a softer Pro glow.

One-pass prompt: "Build public /pricing from the attached design. Put both plans' numbers, price and blurb in lib/plans.ts and derive the bullets from them; make the usage pill and Generate's cap read it. Only list features we have. Signed out, both buttons go to sign-up; signed in, Free is 'Current plan' and Upgrade is disabled with 'Pro checkout opens soon.' Unsplash placeholder photo; phones stack intro, Free, Pro."

## What we learned

A single source of truth is only worth having if everything else reads it. The pricing page was the third place a plan number would have lived (after the usage pill and the Generate check), and moving all three onto `lib/plans.ts` is what makes "change one number" actually change the product. The test is simple: edit the number and see that the screen and the rule both follow. Deriving the copy from the numbers removes the last place where they could drift: a sentence.
