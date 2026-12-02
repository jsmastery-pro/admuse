# AdMuse

AI product ad studio. A signed-in user uploads a product photo, describes the ad, gets 2–4 variations from Cloudinary, refines one by chatting, adds a headline, resizes it to 1:1, 4:5 or 16:9 and downloads it. Every chat is saved. Free and Pro plans with monthly generation limits.

This is a teaching project about building with AI and about system design. Keep code plain and readable, and when you make a design choice, name the principle and the trade-off.

This file is the project's memory: every decision that is still true. Each lasting choice is one line here with its reason; the full trade-off stays in the plan that made it. Plans in `prompts/` are history (`prompts/README.md` indexes them).

## Product limits

- Five screens: Sign in, Sign up, Studio (`/` for a new chat, `/c/[chatId]` for a saved one), Pricing, Profile (`/profile`, `/profile/billing`, `/profile/settings`; reached from the account menu, not the navbar, plan 13). `/design-system` exists in development only.
- Not in v1: landing page, gallery, campaigns, brand kits, teams, analytics, video, social publishing, canvas editors, queue services, Redis. If a request needs one, say so and ask.
- The chat is the interface. No sliders, progress bars or editor panels: actions are pills, status is text ("Generating 2 ads · about 30 s").

## Look

- Cream backgrounds, ink type, a bold technical display face, a clean sans body, subtle mint and teal glows, yellow only for the main action. Rounded panels with thin dark borders, pill buttons, corner brackets, an occasional barcode.
- Display face Chakra Petch (500/600/700), body Inter, icons `lucide-react`. Tailwind's default colors, fonts, sizes, radii and shadows are reset, so only token utilities exist: add a token before using a new value (plan 01).
- Design-system tokens are the source of truth. Voice: short, plain, confident. Never invent testimonials, logos or usage numbers.

## Commands

```bash
nvm use                                # Node 24 (.nvmrc); Prisma 7 refuses odd lines like 23; npm test fails on 22
npm run dev                            # http://localhost:3000
npm run lint
npm run typecheck                      # tsc --noEmit (add the script if missing)
npm run build
npx prisma migrate dev --name <what>   # create + apply a migration; commit it
npx prisma generate                    # after any schema change
npm run probe:headline                 # prove headline text layers sign and render (free; plan 10); probe:vision: 1 AI Vision call (plan 14)
npx prisma db seed                     # dev sample chats for SEED_USER_ID (plan 05)
npm run check:db                       # the database refuses mixed users/chats and broken rules; reads stay per user (plan 05)
npm run check:uploads                  # prove Cloudinary refuses unsigned and cross-user access (lesson 6)
npm run setup:cloudinary               # create or fix the results upload preset (lesson 7)
npm run check:provider                 # one real generation through the provider (--edit, --fill); asks first (lesson 7)
npm run check:credits                  # double clicks, retries, races and refunds never overcharge, on the database (plan 12); check:billing: Clerk matches lib/plans.ts; check:delete: deletion finishes after a crash (plan 13)
npm test                               # lib/validation checks with node --test (plan 04)
npm run check:auth                     # every server action and route handler starts with requireUserId() (plan 03; runs as prebuild)
npm run sweep                          # resolve stuck jobs (lesson 12)
npm run audit:credits                  # check the credit invariant (lesson 12)
```

## Docs first

Never assume a version: read `package.json` and `npm ls`, then the docs for those versions.

- **Next.js:** the bundled docs in `node_modules/next/dist/docs/`. Next.js 16 uses `proxy.ts`, not `middleware.ts`.
- **Clerk:** the Clerk skills (`clerk`, `clerk-setup`, `clerk-nextjs-patterns`, `clerk-billing`) and the Clerk MCP.
- **Cloudinary:** the Cloudinary plugin's MCP servers and skills (`cloudinary-docs`, `cloudinary-transformations`, `cloudinary-upload`, `cloudinary-next`). Image Generation: https://cloudinary.com/documentation/image_generation_api_reference
- **Prisma / Postgres:** Prisma ORM 7 only (`prisma@7`, `@prisma/client@7`). Prisma 8 is a release candidate with a different API: never install `prisma@latest` or follow Prisma 8 docs (`contract.prisma`, `db.orm`). Use the `prisma-cli` and `prisma-client-api` skills, the Prisma MCP, Prisma's v7 Next.js guide, and the PostgreSQL docs for constraints, transactions and locking.
- **Browser:** the Playwright MCP for screenshots.
- When a skill and the installed package disagree, trust the package source.

## Who owns what

Each kind of data has one source of truth. Ask before moving a responsibility.

- **Identity (plans 03, 04):** Clerk 7. Our own sign-in and sign-up forms on `useSignIn`/`useSignUp` in `components/auth/`, drawn exactly from the designs; Clerk's `UserButton` (themed from `components/auth/appearance.ts`) is the account menu. `proxy.ts` is the optimistic gate, private by default, with an allow-list (`/sign-in`, `/sign-up`, `/pricing` and their sub-paths); `requireUserId()` in `lib/auth.ts` (`auth.protect()`) is the real check, first line of every page, layout, route handler and server action. `npm run check:auth`, also run as `prebuild`, proves it for actions and handlers. Public pages (`/pricing`) read the session with `viewer()` (`auth()` plus `unstable_rethrow`; a failure shows the signed-out view), never `requireUserId()`. A thin `User` row (id = Clerk user id) is inserted with the first write, for foreign keys. Never copy email, name or plan: Profile reads them per request (`lib/clerk/profile.ts`). Delete account (plan 13, `lib/account/delete.ts`): refused on Pro or with live jobs, then tombstone → Cloudinary files → User row (cascade) → Clerk user, so a failure leaves a signed-in user who presses again; Clerk's own delete is hidden; Dashboard deletions aren't caught yet (webhook follow-up).
- **Auth pages (plan 04):** Remember me is forget-on-close (a browser-session cookie checked in the signed-in layout; client-side, not a security control). Terms is required and sent as `legalAccepted`; its links come from `NEXT_PUBLIC_TERMS_URL`/`NEXT_PUBLIC_PRIVACY_URL`. `redirect_url` is followed only through `safeReturnPath()` (same origin).
- **Plans:** Clerk Billing decides which plan a user is on; `lib/plans.ts` (plan 11) says what each plan means and is the only place those numbers live (pricing bullets derive from it). Clerk Billing (dev, plan 12): `pro` $19/month with features `four_variations`, `hd_download`, `full_history`; Clerk's default `free_user` is Free and never checked. `lib/entitlements.ts` is the only code naming Clerk slugs: the plan picks `lib/plans.ts` limits, features come from `has({ feature })`. Every paid action and page calls `getEntitlements()` after `requireUserId()`. `npm run check:billing` keeps Clerk and `lib/plans.ts` in step; Upgrade is `CheckoutButton` with `NEXT_PUBLIC_CLERK_PRO_PLAN_ID`.
- **Data:** Postgres via Prisma 7, not MongoDB: the data is relational and credits need transactions, foreign keys and check constraints. Schema `prisma/schema.prisma`; migrations `prisma/migrations/` (committed, never edited once applied). One client in `lib/prisma.ts`. Queries live in `lib/data/`; every function takes `userId`. The agreed model is `docs/data-model.md` (User, Chat, Message, Asset, Generation, UsageMonth), built by plan 05's `init` migration (CHECKs are SQL in it): change it only with the user, and with a migration.
- **Dev data (plan 05):** `npx prisma db seed` gives the sample chats to `SEED_USER_ID` (and one to `user_other`, for the 404); a rerun writes nothing. `lib/data/images.ts` is the only place ids become URLs: signed Cloudinary URLs via `lib/cloudinary/urls.ts`; seeded `sample/…` ids stay Unsplash placeholders until a cleanup plan.
- **Images:** Cloudinary makes and stores every pixel. All calls in `lib/cloudinary/`; jobs only call its start, check and find. No fake image provider. Uploads (plan 06): the browser posts to `users/<userId>/uploads/<uuid>` with params the server signed (no preset; `authenticated`, `overwrite=false`, jpg/png/webp); ownership is that prefix, and Generate saves nothing until `confirmUpload`'s Admin API read. Results (plan 07): `image_to_image` by `fetch` (the SDK has no methods), model `auto`/`economy_fast`, 3:4 at 2K, signed preset `admuse_results` (`npm run setup:cloudinary`). Renditions (plan 10): 1:1/4:5 `c_fill,g_auto`, the headline a text layer drawn after the crop, 16:9 a crop of the version's stored fill; signed by `signTransformation` over the decoded transformation.
- **Jobs (plan 07):** the `Generation` table is the queue and the ledger. `lib/jobs/transitions.ts` moves a job only by compare-and-set (`userId` + id + expected status); `run.ts` runs in `after()` once the transaction commits, checks Cloudinary every 2 s to a 90 s deadline, and never re-sends a start: an unknown start looks for `generations/<id>`. The studio polls `GET /api/messages/<id>/ads` every 2 s. The charge (plan 12) is `charge()` in `lib/data/usage.ts`: one conditional UPDATE in the queuing transaction, after the row holding the idempotency key; never an 'enough left?' read first (it refuses retries of paid presses). lesson 12 the sweeper. 16:9 fill (plan 10): a `fill` job on the effect engine (`fill-v1`), one per version by `Generation_one_rendition_key`; its result is a child Asset, never selected or listed as an ad, and `findVersion` accepts only message jobs.
- **Actions:** `lib/actions/` maps each pill to its provider call and credit cost. `ad-direction.ts` is the only code that writes what we ask the image model (plan 08): each job's exact prompt and versioned direction key are saved in the queuing transaction, and the runner sends only the saved prompt. A key fixes the template (the brief and the insight are its inputs): reword by adding a version, never by editing. Product insight (plan 14): AI Vision reads each upload once by `asset_id` (`lib/cloudinary/vision.ts`), cached in its context `admuse_insight`; `-v3` directions fill in product, colours, materials and setting; `cleanInsight` drops drawable words; no insight → `-v2`, never a failure. `npm run try:prompt -- "<words>"` shows a reword on 2 real ads. Edits (plan 09): Edit is `image_to_image`; Background and Remove are effects (`e_gen_background_replace` with a seed from the press key, `e_gen_remove` with `remove-shadow_true`), and the job saves the effect string as its prompt, checks the signed URL with HEAD until 200, then copies it to `generations/<id>`. Every result is a child `Asset` of its source version.
- **UI:** primitives in `components/ui/` (shared focus and disabled styles in `styles.ts`); tokens in `app/globals.css` (`@theme`). No raw colors, fonts or radii elsewhere.
- **Studio UI (plan 02):** assistant messages are status text derived from ad statuses (`components/studio/status-line.ts`); no language model writes replies (AI Vision only reads the photo, plan 14). Three columns and the single-row header start at `xl` (1280 px); below it the sidebar folds into a `<details>`. The account menu (`UserButton`) sits at the bottom of the sidebar from `xl`, in the header below. Plan 09: the preview's Versions strip is derived from `parentId` (failed edits left out; labels "Ad N · Vk"), and clicking a version saves `Chat.selectedAssetId` with `selectAd`. Ad names come from `lib/data/labels.ts` (studio and file names); downloads go through `/api/ads/<id>/download` (302 to a signed attachment).

## Design invariants

Correctness rests on these. Never break one without asking; every plan says which it touches.

1. **Ownership:** every read and write of user data filters by the caller's `userId`. Not yours and not found look the same: 404.
2. **Credits move only in a transaction**, together with the job rows they pay for. Conditional increment (`used + cost <= limit`), never read-then-write.
3. **Idempotency:** every paid job has a unique `idempotencyKey`. A repeat returns the existing job (catch P2002) and charges nothing.
4. **Status moves forward only:** queued → running → succeeded | failed. Each transition is a compare-and-set (`updateMany` with the expected status); 0 rows means someone else did it. Failing refunds in the same transaction.
5. **No transaction across a network call.** Transaction → external call → transaction.
6. **Asset pixels are immutable.** Edits create a new `Asset` with `parentId`. Only cheap presentation data changes in place: `Chat.selectedAssetId` and an asset's headline.
7. **Derive cheap, store expensive:** crops, headlines and formats are signed URLs; generative fill and upscale run once as jobs and are stored, at most one live job per source image and action.
8. **Deterministic public IDs:** results live at `generations/<generationId>`, so a retry or the sweeper finds what already exists.
9. **Validate at every boundary** with zod: actions, route handlers, provider responses, model output.
10. **Every external call has a timeout.** Retry only idempotent calls; never re-send starting a paid task. An unknown start looks for its result until the deadline, then completes or refunds.

## Cost safety

- A **generation** is one AI-made image. Generate = 1 per variation; Edit, Background, Remove = 1; 16:9 fill = 1 (once per asset); headline, crop, download = 0. Limits (UTC calendar month): Free 10 and 2 variations; Pro 200 and 4.
- Save every AI result as its own Cloudinary asset before doing anything else to it. Chained AI effects in one URL re-run and re-bill every step.
- Strict transformations and restricted fetched URLs are on, and every image is `authenticated`: the browser only gets URLs the server signed. A setting is a claim until `npm run check:uploads` proves it.
- No fake image provider. Test credits, ownership and status changes straight against the database, and failures with requests Cloudinary refuses (they start nothing). Each plan states a small real budget, usually 2 to 4 generations, for one end-to-end check; ask before going over.

## Rules

- Secrets live in `.env` (git-ignored), named in `.env.example`. Only `NEXT_PUBLIC_` values reach the browser.
- Every server action and route handler: `requireUserId()` first, validate input, then scope by `userId`. Server actions are public endpoints.
- Prompts up to 500 characters; uploads JPG, PNG or WebP up to 10 MB.
- Never use `$queryRawUnsafe`. Raw SQL only through tagged `$queryRaw`.
- Ask before adding a dependency or service, changing a schema that holds data, deleting data, resetting the database or deploying.
- Whenever you need input, use the question panel: two to four options, recommended first, batched.

## Building from designs

Designs arrive as images attached to the prompt. Pages match them: layout, spacing, colors, type, radii, icons, copy.

- A UI plan describes the design well enough to build without the image. Map every value to a token; list missing ones as proposed tokens.
- Icons come from the chosen library.
- Photos the design shows but the repo lacks (product shots, ad examples, avatars): before building, ask in the question panel whether the user will provide them or you should use free stock images (Unsplash, Picsum) for now. Mark stock images as placeholders, list them in the plan, and allow their host in `next.config.ts`.
- Anything without a data source yet is a decision in the plan, never faked. Designs are desktop: derive phone layouts and list the choices.
- After building, screenshot at 1440 px and 390 px, compare, list differences, fix, repeat.

## Known gotchas

- **Prisma 7:** generator `prisma-client` with an `output` path; import from that path, not `@prisma/client`. A driver adapter is required (`new PrismaClient({ adapter: new PrismaPg({ connectionString }) })`). The config file is `prisma7.config.ts` from Prisma 7.10 (`prisma.config.ts` before); keep only one, starting with `import "dotenv/config"`.
- **Check constraints:** Prisma's schema can't express them. `migrate dev --create-only`, add the SQL, then apply.
- **Partial indexes:** the `partialIndexes` preview (`where: raw("…")`). Write an IN list the way Postgres stores it (`status = ANY (ARRAY['a'::"Enum", 'b'::"Enum"])`), or every `migrate dev` plans a drop and recreate.
- **Prisma errors (pg adapter):** unique P2002, foreign key P2003, CHECK P2039 with Postgres code 23514. Interactive transactions pass `{ maxWait: 5_000, timeout: 10_000 }`: the default 2 s start fails on the remote database.
- **`migrate dev` on Prisma Postgres** can hang after applying. Trust `npx prisma migrate status`.
- **Prisma Postgres URLs:** use `postgres://…`. `prisma+postgres://accelerate…` URLs are retired on 1 Dec 2026. A database from `npx create-db` is deleted after 24 hours unless claimed.
- **Cache Components and the clock:** call `connection()` (from `next/server`) before `new Date()` or `randomUUID()` in a server render, inside a Suspense boundary.
- **Image Generation:** `image_to_image`, `"async": true`, one image per request, 20–40 s, the photo referenced by its `asset_id`. It ignores the preset's `type`, so results land as public `upload` and the job renames them to `authenticated`. A repeat start to the same public id bills again. A key without upload permission returns a temporary image: a failure. 403 "no active subscription" means the add-on was never activated. It ignores the preset's tags too (results are tagged `image-to-image`). Auto `balanced_fast` picked `gpt-image-2.5-flare-edit` at about 8 credits an image: price is a runtime fact. `economy_fast` picks `flux-2-flash-edit` at about 2 credits an image; tasks don't report `used_by_request`. It can return an all-black image as a success. It draws the words a prompt forbids ("keep the label" gave a sneaker a tag reading "Keep"; "studio" draws a light on a stand): describe the clean image you want, never the text. A 429 `MG_00602` means the add-on quota is used up: read it with the Admin API `usage()` (`image_generation`) before budgeting a real run. The studio direction on the perfume photo came back all black twice (plans 08, 14): a result check is a follow-up. AI Vision (plan 14) is its own add-on (403 'no active subscription' when off), about 120 tokens and 7–10 s a call, and reads `authenticated` assets by `asset_id`; per-call tokens are `addons_quota[].used_by_request`.
- **Double billing:** an eager AI edit must match the delivered URL exactly; saving results as new assets avoids this. `f_auto` and widths re-run AI on AI URLs.
- **Silent failures:** a failed on-the-fly AI transformation only shows in `X-Cld-Error`. Give up after 90 s and refund. Sign effect URLs with `raw_transformation` and plain words: Cloudinary checks the signature on the decoded text, and the SDK's `{ effect }` writes spaces as `_` and mis-signs `%20` next to `;` (401). `e_gen_remove` on part of the product damages it ("the ribbon bow" took the cap). Text layers: sign over the decoded transformation (the SDK's signature gets 401) and double-encode `,` `/` `%`; Chakra Petch@google draws only Latin and Thai (other scripts return 200 as empty boxes, emoji 400): look at the pixels.
- **Folders:** this account is in FIXED mode (`FOLDER_MODE` in `lib/cloudinary/uploads.ts`; `check:uploads` verifies): the folder is the public id's path (no `asset_folder`), and the Admin API reports `folder`. Strict transformations block even an unsigned original.
- **Uploads:** Server Actions reject bodies over 1 MB. The browser posts to Cloudinary with params the server chose and signed (never sign browser-chosen params), and the server confirms the file with the Admin API before any row is saved. Strict transformations block `CldImage`'s unsigned URLs.
- **Cloudinary SDK timeout:** its `timeout` option never aborts; wrap calls in our own timeout.
- **Clerk Billing:** dev uses Clerk's test gateway (4242 4242 4242 4242); the dev drawer has 'Pay with test card'. After checkout call `session.reload()` or `has()` keeps the old plan. End a test subscription with `DELETE /v1/billing/subscription_items/<id>?end_now=true`. Production needs your own Stripe; USD only.
- **Clerk theming:** variables on `ClerkProvider` point at tokens (`var(--color-ink)`); `elements` classes go on each component (on the provider they leak into the profile modal). Clerk caps inputs at 36 px: add `max-h-none`. Clerk's CSS sits in layer `clerk` before `utilities`, so our classes win; reach unkeyed `cl-internal-*` wrappers from a keyed parent (`[&>div]:…`). The Clerk CLI writes keys to `.env.local`: move them to `.env`.
- **Clerk settings:** sign-up fields need the app claimed (`clerk auth login`). Change them with `clerk config patch` after a `--dry-run`; rename the app with `clerk api --platform` `PATCH /platform/applications/<id>` (the name shows in emails). Custom sign-up renders `<div id="clerk-captcha" />`. Clerk Protect shows headless browsers a "Verify you are human" check: test sign-ups with Clerk testing tokens (`@clerk/testing`), never by clicking the check. To test as a given account, sign in with a sign-in ticket (`POST /v1/sign_in_tokens`, then `signIn.create({ strategy: "ticket" })`). After `users.deleteUser`, the browser's `signOut()` can hang: bound it, then do a full page load. `UserProfile` with path routing reads the URL, so it needs Suspense under Cache Components; `profileSection__danger` hides its delete section.
- **Errors in layouts:** `error.tsx` doesn't catch its own layout. Wrap each data read in a layout in `InlineError` (`catchError` from `next/error`, plan 05).
- **Layout data after an action:** call `refresh()` (from `next/cache`) before `redirect()`, or the header's usage pill keeps its old number.
- **Stale dev server:** Turbopack's dev cache can serve an old `globals.css` and old server code, including an old `requireUserId()`. Delete `.next/dev` and restart `npm run dev`; prove auth changes on `next build && next start`.
- **Tailwind v4 focus rings:** `outline-none` sets the outline style to none and `outline-2` reuses it, so no ring shows. Add `outline-solid`, as `components/ui/styles.ts` does.
- **Screenshots at 390 px:** headless Chrome clamps its window to 500 px. Emulate the viewport (DevTools `Emulation.setDeviceMetricsOverride`) and check `scrollWidth` equals the width.
- **Streamed not-found:** behind Suspense (and params under Cache Components need it) `notFound()` keeps status 200 and Next adds `noindex`. Prove "not yours = not found" by comparing response bodies; route handlers can return a real 404. Signed out, the proxy answers `/api/…` with a 307 to sign-in, so prove a route's 404 while signed in.
- **URL hooks in layouts:** `usePathname`/`useSelectedLayoutSegment` need a Suspense boundary on dynamic routes. Pass the active section from each layout instead (`app/(app)/_components/site-header.tsx`).
- **Class overrides:** `cx()` joins classes, it doesn't merge them, so a caller's class can't reliably beat a component's own utility for the same property. Add a prop instead (`Button size`, `Barcode size`).

## How we build features

**Design session** ("plan with me", "walk me through", "interview me"): no code. Start from zero and go step by step: what the app remembers, then the tables, then one at a time. Ask one or two simple questions per turn, each with a recommended answer and its trade-off; save hard questions for last; push back when an answer breaks an invariant. Finish with a summary to approve, then write the document and add a line here pointing at it.

**Small change** (one-sentence diff), or "just do it": do it, run the checks, report.

**Anything bigger:**

1. **Understand.** Load every skill the request names and any that fits. Study attached designs, the code involved and the docs for every API.
2. **Ask.** If scope, behavior, data shape or cost is unclear, ask in the question panel. Pick sensible defaults for the rest and list them.
3. **Plan.** Copy `prompts/TEMPLATE.md` to `prompts/NN-feature-name.md`, fill it in, including the Design section, set `Status: review`, and index it. Self-contained: a fresh session can build from this file plus the plan.
4. **IMPORTANT: stop for approval.** Write no app code until the user approves. Summarize in five lines and ask: "Approve and build now", "Approve, I'll build in a fresh session", or "Change something".
5. **Build** step by step ("build plan NN" starts here). Tick and commit each step as its check passes. If a step needs something the plan didn't approve, stop and ask.
6. **Verify** with evidence: run every check in Verification and show the output.
7. **Close out.** Write `## Result` and `## What we learned`, set `Status: done`, update the index. Propose edits to this file: one line with its reason for each lasting choice the plan made; rewrite or delete stale lines; keep it under 170 lines. Ask before saving.

## Reporting

End every code change with these headings, leaving out empty ones:

- **Done:** the outcome, then each file changed and how.
- **Verified:** each check with ✅ or ❌ and its evidence. Never ✅ without running it.
- **Design:** the principle applied and the invariants touched.
- **Spent:** real generations and Cloudinary credits used.
- **You need to:** actions only the user can take.
- **Test it yourself:** numbered steps ending with `Expected:`.
- **Notes:** defaults, trade-offs, follow-ups.

## Checks

- `npm run lint`, `npm run typecheck` and `npm run build` pass.
- Schema changes come with a committed migration; `npx prisma migrate status` is clean.
- Data pages handle loading, empty and error states; UI matches its design at 1440 px and 390 px.
- Every new entry point checks session, input and ownership; every paid path refunds on failure.