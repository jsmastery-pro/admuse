# 07 · Generate ads

Status: done

<!-- review → approved → done, or dropped. Only the user approves. -->

**Request:** "Generate real ads with Cloudinary's image generation using the cloudinary skills. When the user sends a prompt, make 2 variations from their product photo, save each one as its own private image in Cloudinary, and show each one in the chat as it goes from waiting to generating to done or failed."

## Goal

On `/`, a signed-in user uploads a product photo, describes the ad and presses Generate. The chat opens at `/c/<chatId>` with their prompt and two ad tiles marked **Waiting**. Within a couple of seconds each tile switches to **Generating** ("Generating 2 ads · about 30 s"), and about 20 to 40 seconds later each one turns into a real ad that Cloudinary made from their photo, or into **Failed**. Every ad is its own private (`authenticated`) Cloudinary image at `generations/<generationId>`, shown only through signed URLs. The first finished ad opens in the preview, where resize and download already work. Reloading the page, or opening the chat in another tab, shows the same states, because they come from the database, not the browser.

## Out of scope

- **Credits** *(user's choice)*: every job is written with `cost = 0`, so the monthly counter never moves and the usage pill stays where it is. The refund code is written now and refunds `cost`, so lesson 10 only has to add the charge and `check:credits`.
- **Prompts inside a saved chat** *(user's choice)*: the composer on `/c/[id]`, Edit, Retry failed, Background and Remove keep their "isn't connected yet" notice. They reuse this plan's job runner later.
- **The sweeper** (`npm run sweep`, lesson 12): a job left `running` by a server that died mid-job stays "Generating" until then. See Risks.
- **Clerk Billing / `lib/entitlements.ts`**: the Free placeholder in `lib/data/usage.ts` (2 variations) stays the only plan rule. With 2 variations the only choice for Free, every Generate makes 2 ads.
- **Removing the seed's Unsplash placeholders**: seeded chats keep them. Real chats get real images.
- 16:9 fill, upscale, headlines, deleting orphaned or failed result files.

## Decisions

- **Model: `{ "mode": "auto", "preference": "economy_fast" }`** *(user's choice, changed at build)*. Cloudinary picks an edit model per request, cost first, and never one that usually takes more than 30 s. Planned as `balanced_fast`; it picked `gpt-image-2.5-flare-edit` at about 8 credits an image, so the user switched to `economy_fast` and kept 2K. The model it used (`data.assets[].model.id`) goes to the server log, not the database (no column for it; the ledger keeps only validated, needed facts).
- **Plain `fetch`, not the SDK.** `cloudinary@2.11.0` has no Image Generation methods (checked `node_modules/cloudinary/lib`). Calls go to `https://api.cloudinary.com/v2/generate/<cloud>/…` with Basic auth (API key and secret from `credentials()`), each with `AbortSignal.timeout`. The SDK is still used for the rename and the Admin API read.
- **Request** (`POST /v2/generate/<cloud>/image_to_image`):
  - `prompt`: a fixed frame around the user's words, built in `lib/actions/generate.ts`: *"Advertising photograph of the product in [1]. {user prompt}. Keep the product exactly as it appears in [1]: same shape, colours, label and text. No added logos, words or watermarks."* (headlines are added later as a free overlay, so the model must not draw text).
  - `reference_images: [{ source_type: "managed_asset", asset_id: <the photo's cloudinaryAssetId> }]` (READ permission is checked by Cloudinary).
  - `image_size: { aspect_ratio: "3:4", resolution: "2K" }`. Our formats are 1:1, 4:5 and 16:9; 4:5 is the default view and the API's closest supported ratio is 3:4, so both 4:5 and 1:1 are crops of it. 2K (about 1536 × 2048) keeps the 1080 px renditions from being upscaled. `check:provider` prints `used_by_request`: if 2K costs more than 1 Image Generation credit per image, I stop and ask before building on it.
  - `format: "png"` (the default; a lossless master that renditions recompress with `f_auto`).
  - `target: { target_type: "managed_asset", public_id: "generations/<generationId>", upload_preset: "admuse_results" }` (invariant 8: deterministic public id).
  - `async: true`, no `notification_url` (we poll; a webhook needs a public URL, a signature check and a `check:auth` exception).
- **Results preset `admuse_results`**, created or fixed by `npm run setup:cloudinary` (idempotent: reads it, then updates or creates it): signed only (`unsigned: false`), `type: authenticated`, `overwrite: false`, `unique_filename: false`, `use_filename: false`, tag `admuse-result`. Without it Cloudinary applies the account's default preset, which nobody chose. The API ignores the preset's `type` (AGENTS.md gotcha), so…
- **…each job renames its result to `authenticated`** with `uploader.rename(id, id, { type: "upload", to_type: "authenticated", overwrite: false })`, then reads it back with the Admin API (`asset_id`, `format`, `bytes`, `width`, `height`, zod-validated) before saving the Asset. Until the rename, the file is a public `upload`, but strict transformations already refuse an unsigned URL for it (plan 06 proved this), and only our server knows its id.
- **Where jobs run: `after()` in the `createChat` server action**, once the transaction has committed. `after` runs even though the action ends in `redirect()` (Next docs, `after.md`). Each of the 2 jobs runs independently (`Promise.allSettled`).
- **Timing (invariant 10):** start request 15 s; each task check 10 s; checks every 2 s; the whole job's deadline is 90 s from `startedAt`; rename and Admin API read 10 s each. Checks, rename and the Admin read are safe to repeat; **the start is never re-sent** (a repeat bills again).
- **How a start can end:**
  - `202` with a `task_id`: save it, check the task every 2 s.
  - A refusal that starts nothing (`400`, `401`, `403`, `404`, `422`, `429`): fail the job now with a short reason (`refused: <category> <code>`). `403` "no active subscription" means the add-on isn't active (gotcha); the log says so.
  - Unknown (timeout, network error, `5xx`): we don't know whether it started, so we never re-send. Instead we look for `generations/<id>` itself (Admin API, `authenticated` then `upload`) every 10 s until the deadline, then complete or fail.
- **How a task can end:** `completed` with a `managed_asset` whose `public_id` is ours: rename, read, complete. `completed` with `storage_type: "temporary"` (a key without upload permission, gotcha): fail, `temporary result`. `failed`: fail. Still `pending`/`processing` at the deadline: one last look for the file by public id, then complete or fail.
- **Status reads: a narrow route, polled every 2 s** (AGENTS.md "Jobs"). `GET /api/messages/<messageId>/ads` returns `{ ads: Ad[] }` for that one message, scoped by `userId`; 404 for a malformed, missing or someone else's id. `Cache-Control: no-store`. The browser polls only while one of the message's ads is waiting or generating, stops on unmount, and calls `router.refresh()` once when they're all done (so the server-rendered chat and header catch up). Rejected: server-sent events (one long-lived connection per tab, harder to scope and to reconnect) and polling the whole page with `router.refresh()` every 2 s (re-renders the sidebar and header each time).
- **Repeat Generate (same key) re-kicks the message's queued jobs.** If the server died after the commit but before `after()` ran, the jobs would sit queued forever; a retry schedules them again, and the claim's compare-and-set makes a second runner harmless.
- **Variations:** `createChat` takes `variations` (2 or 4) and refuses more than `maxVariations` (2 on the Free placeholder). The new-chat screen already sends the picker's value.
- **Failed copy:** the status line says "not charged" instead of "refunded" ("The ad failed · you weren't charged."). It is true now (cost 0) and stays true after lesson 10 refunds. The failed tile stays as designed.
- **Selection:** when a job succeeds, the same transaction auto-selects it by compare-and-set (`selectedAssetId` is null or still the photo's previous pick), so a slow job never overrides the user's click (data model §4). The browser mirrors this: with nothing picked, the preview shows the first finished ad.

## Context

- Read: `AGENTS.md`, `docs/data-model.md` (§3 Generation and Asset, §4 "Run a job", "Fail and refund"), `prisma/schema.prisma` and the `init` migration's CHECKs, `prompts/06-uploads.md`, `lib/cloudinary/{client,uploads,urls}.ts`, `lib/data/{chats,images,types,usage}.ts`, `app/(app)/(studio)/{actions.ts,page.tsx,layout.tsx,c/[chatId]/page.tsx}`, `components/studio/{chat-studio,new-chat,ad-tile,status-line,preview-panel,composer,message-bubble}.tsx`, `scripts/{check-auth.mjs,check-db.ts}`, `next.config.ts`, `.env.example`.
- Docs read: Cloudinary Image Generation API reference v1.5.0 (https://cloudinary.com/documentation/image_generation_api_reference): `image_to_image` body (`reference_images` by `asset_id`, `model` auto with `balanced_fast`, `image_size` aspect ratios `1:1 16:9 9:16 4:3 3:4`, `target` managed asset with `public_id` and `upload_preset`, `async`), the 202 task envelope, `GET /v2/generate/<cloud>/tasks/<task_id>` (`pending`, `processing`, `completed`, `failed`), `GeneratedAsset.storage` (`managed_asset` vs `temporary`), error envelope (`category`: `user_error`, `auth_error`, `server_error`, `rate_limit_error`; codes 400/401/403/404/422/429/500/502), `limits.addons_quota[].used_by_request`. Next.js 16 `after()` (`node_modules/next/dist/docs/01-app/03-api-reference/04-functions/after.md`).
- Skills loaded: `cloudinary-docs`. At build: `cloudinary-upload` (rename, upload presets), `cloudinary-transformations` (rendition URLs, unchanged), `prisma-client-api` (`updateMany` compare-and-set, transactions).
- Builds on plan 05 (schema, `check:db`) and plan 06 (confirmed upload with `cloudinaryAssetId`, signed URLs, `createChatWithPhoto`, `withTimeout`).

## Design

- **Principle:** *the database row is the queue, and every status change is a compare-and-set.* A job moves queued → running → succeeded | failed only through `updateMany … WHERE status = <expected>`, so a double run, a retry or a late answer changes 0 rows instead of doing the work twice. Around it, *transaction → network call → transaction*: no transaction is open while we wait on Cloudinary.
- **Data:** no schema change, no migration. Writes use `Generation` (`cost 0`, `usageMonth` = this UTC month, key `<message key>:<n>`, `providerTaskId`, `error`, timestamps), `UsageMonth` (row inserted if missing, for the foreign key; `used` unchanged), `Asset` (`kind: result`, `parentId` = the photo, `generationId`, `publicId = generations/<id>`) and `Chat.selectedAssetId`. Every CHECK already fits: a result has a parent and a generation, a failed job has an error, a finished one has `finishedAt`.
- **Flow** (Generate on `/`):
  1. Browser: `createChat({ publicId, prompt, variations, idempotencyKey })`.
  2. Server action: `requireUserId()` → zod → variations ≤ `maxVariations`.
  3. **[network call]** `confirmUpload` (plan 06, Admin API).
  4. **[transaction]** upsert User (refuse `deletedAt`) → Chat → upload Asset → Message → `UsageMonth` insert-if-missing → N `Generation` rows `queued`, `cost 0`, keys `<key>:1…N`. Returns the chat id and the job ids. A repeat (P2002) returns the earlier chat and its message's still-`queued` job ids.
  5. `after(() => runJobs(jobIds))`, `refresh()`, `redirect("/c/<chatId>")`.
  6. The chat page renders the prompt and N **Waiting** tiles; the browser starts polling the message's route every 2 s.
  7. Per job (`lib/jobs/run.ts`):
     1. **[single-statement write]** claim: `updateMany` queued → running, `startedAt = now()`, only if the user has no `deletedAt`. 0 rows → stop (someone else has it).
     2. Read the job, the photo's `cloudinaryAssetId` and the message text (by job id and its `userId`).
     3. **[network call]** start `image_to_image` (15 s). Refused → step 7.7. Unknown → step 7.5 by public id.
     4. **[single-statement write]** `updateMany` save `providerTaskId` where status `running`.
     5. **[network calls]** every 2 s until 90 s after `startedAt`: check the task (10 s each). Completed → 7.6. Failed / temporary → 7.7. Deadline → one look for the file by public id → 7.6 or 7.7.
     6. **[network calls]** rename to `authenticated` (skip if already there), then Admin API read, zod-validated. Then **[transaction]** `updateMany` running → succeeded with `finishedAt` (0 rows → stop, don't create anything) → create the result Asset → compare-and-set `Chat.selectedAssetId`.
     7. **[transaction]** fail: `updateMany` queued|running → failed with `error` (≤ 300 chars) and `finishedAt`; if 1 row changed, `UsageMonth.used -= cost` (0 for now) for the job's `usageMonth`.
  8. The poll route returns the new statuses; done tiles get signed URLs; when none are in flight the browser stops polling and calls `router.refresh()`.
- **Invariants:**
  1. *Ownership:* the action scopes every write by the caller's `userId`; the poll route reads `Message WHERE id AND userId`; jobs only read and write rows of their own `userId`; the reference image is the caller's confirmed upload. Not yours = not found = 404.
  2. *Credits:* untouched (cost 0). The ledger rule `used = SUM(cost)` still holds (0 = 0). The refund path exists and moves `cost`.
  3. *Idempotency:* the Message key, then `<key>:<n>` per job, both `UNIQUE (userId, idempotencyKey)`. A repeat writes nothing new and only re-kicks queued jobs.
  4. *Forward only:* every transition is an `updateMany` with the expected status; 0 rows means someone else did it. Proven in `check:db`.
  5. *No transaction across a network call:* claim, save task id, complete and fail are each their own short write; every Cloudinary call sits between them.
  6. *Immutable pixels:* each ad is a new Asset with `parentId` = the photo; `overwrite: false` in the preset and the rename.
  7. *Derive cheap, store expensive:* the AI image is generated once and stored; 1:1, 4:5 and downloads are signed crops of it.
  8. *Deterministic public ids:* `generations/<generationId>`, so an unknown start or a crash can find what Cloudinary made.
  9. *Validate at every boundary:* action input; the start response, task response and Admin API answer (zod); the route's `messageId`.
  10. *Timeouts:* every call above; the start is never retried; an unknown start looks for its result until the deadline.
- **Failure modes:**
  - Step 3 or 4 fails: nothing saved (plan 06 behaviour).
  - Server dies after step 4, before `after()` runs: jobs stay queued; pressing Generate again (same key) re-kicks them. Otherwise the lesson 12 sweeper.
  - Two runners for one job (re-kick while the first runs): the claim lets one through.
  - Start refused (bad prompt, content check, add-on inactive, rate limit): job fails at once; nothing was started, so nothing was billed.
  - Start times out: never re-sent; we look for `generations/<id>` until the deadline. Found → succeeded. Not found → failed (if Cloudinary finishes later, the file is an orphan for the sweeper).
  - Server dies mid-job (after claim): the job stays `running` and the tile says Generating until the sweeper (lesson 12) finds it by public id and completes or fails it. Documented risk.
  - Rename fails or times out: retried on the next 2 s tick until the deadline (rename and read are idempotent), then failed.
  - Complete transaction fails after the file is authenticated: the job is failed at the deadline; the file is an orphan for the sweeper. The ledger stays right.
  - Poll request fails: the browser keeps polling on its 2 s timer; a 404 stops it.
- **Trade-offs:**
  - *`after()` in the web process* vs *a queue service*: no new infrastructure (AGENTS.md: no queue services in v1), at the cost of losing in-flight jobs on a restart, which the database row and the sweeper recover.
  - *Polling Cloudinary's task* vs *`notification_url` webhook*: polling works on localhost and needs no public endpoint, signature check or `check:auth` exception; it costs about 15 small requests per job.
  - *Polling a per-message route* vs *server-sent events*: stateless, scoped, cacheable to nothing; 2 s worst-case lag.
  - *Rename after generation* vs *trusting the preset's `type`*: one extra call per ad, because the API ignores `type` and the image must end up private.
  - *Cost 0 now* vs *charging now*: a smaller plan and a clean lesson 10, but nothing in AdMuse caps real Cloudinary spend until then (see Risks).

## Cost

- Generations per user action: Generate = **2** Cloudinary Image Generation runs (one per variation). AdMuse charges **0** credits until lesson 10.
- Tests: **3 real generations** at most. `check:provider` spends 1 (after asking); one end-to-end Generate in the browser spends 2. Refusal cases (bad `asset_id`, bad preset) start nothing and cost nothing. I ask before any generation beyond these 3.

## Steps

- [x] 1. `lib/cloudinary/generation.ts`: `startGeneration`, `checkTask`, `findResult` (Admin API by public id, `authenticated` then `upload`), `makePrivate` (rename + read), zod schemas for every response. (check: `npm run typecheck`)
- [x] 2. `scripts/setup-cloudinary.ts` + `npm run setup:cloudinary` (create or fix `admuse_results`). (check: run it twice; the second run says "already correct")
- [x] 3. `lib/jobs/transitions.ts` (`claim`, `saveTask`, `complete`, `fail`, each a compare-and-set) and `lib/jobs/run.ts` (`runJob`, `runJobs`); `lib/actions/generate.ts` (prompt frame, cost 0). (check: typecheck)
- [x] 4. `lib/data/chats.ts`: the create transaction adds `UsageMonth` and N queued Generations and returns job ids (and re-kick ids on a repeat); `getMessageAds(userId, messageId)`; `AssistantMessage.messageId`. `check:db` gains: N queued jobs with cost 0 and `used` unchanged; repeat key → same chat, still N jobs; claim twice → one wins; complete after fail → 0 rows; fail twice → refunds once; succeeded job has its result Asset; auto-select doesn't override a user's pick. (check: `npm run check:db`, no Cloudinary calls)
- [x] 5. `scripts/check-provider.ts` + `npm run check:provider`: refusal case first (a throwaway job whose photo has an unknown `asset_id`, run through the real `runJob` → refused, `failed`, no task, 0 credits); then, after typing `yes`, one real generation from a small uploaded check photo through the same functions; prints duration, model, `used_by_request`, the rename, unsigned URL 401 / signed 200; deletes everything it made. (check: all ✅; 1 generation spent)
- [x] 6. `createChat` takes `variations`, runs `after(() => runJobs(ids))`; `app/api/messages/[messageId]/ads/route.ts`. (check: `npm run check:auth` counts the route; curl the route signed out → 404)
- [x] 7. UI: `new-chat.tsx` sends `variations`; `use-ad-updates.ts` polls in-flight messages; `chat-studio.tsx` merges updates, selects the first finished ad when none is picked, refreshes once when done; `status-line.ts` copy. (check: one real Generate in the browser, 2 generations spent)
- [x] 8. Verification below; screenshots at 1440 px and 390 px of Waiting, Generating and done (and Failed from a refused start, which costs nothing).

## Files

- Create: `lib/cloudinary/generation.ts`, `lib/jobs/transitions.ts`, `lib/jobs/run.ts`, `lib/actions/generate.ts`, `app/api/messages/[messageId]/ads/route.ts`, `components/studio/use-ad-updates.ts`, `scripts/setup-cloudinary.ts`, `scripts/check-provider.ts`.
- Change: `package.json` (`setup:cloudinary`, `check:provider` scripts), `lib/data/chats.ts`, `lib/data/types.ts`, `app/(app)/(studio)/actions.ts`, `components/studio/new-chat.tsx`, `components/studio/chat-studio.tsx`, `components/studio/status-line.ts`, `scripts/check-db.ts`, `prompts/README.md`, `AGENTS.md` (at close-out, with approval).

## Acceptance criteria

- WHEN a user presses Generate with a confirmed photo and a valid prompt THE APP SHALL save the chat, the message and 2 queued Generation rows (cost 0) in one transaction and open `/c/<chatId>` showing 2 Waiting tiles.
- WHEN a job is claimed THE APP SHALL start exactly one Cloudinary `image_to_image` request for it, with the photo's `asset_id` and public id `generations/<generationId>`, and never re-send it.
- WHEN Cloudinary finishes a job THE APP SHALL make the image `authenticated`, save it as a `result` Asset whose parent is the photo, mark the job succeeded in the same transaction, and show it in the chat through a signed URL.
- WHEN a start is refused, a task fails, a result is temporary, or 90 s pass without a result THE APP SHALL mark the job failed with a short reason and show a Failed tile.
- WHILE any ad of a message is waiting or generating THE CHAT SHALL check its status every 2 s and update each tile on its own.
- WHEN Generate is repeated with the same key THE APP SHALL create no new rows and start no new Cloudinary request for a job that already started.
- WHEN anyone asks for another user's message status THE ROUTE SHALL return 404, the same as for a missing message.
- WHEN an unsigned URL asks for a result image THE ACCOUNT SHALL refuse it.

## Verification

- `npm run lint`, `npm run typecheck`, `npm test`, `npm run build` (`check:auth` counts 2 server actions and 1 route handler).
- `npm run setup:cloudinary` twice: created, then "already correct".
- `npm run check:provider`: refusal ✅ (no task id, 0 credits); real generation ✅ (task completed, renamed to `authenticated`, unsigned URL 401, signed 200, check assets deleted); prints duration, model and credits used.
- `npm run check:db`: plan 05 and 06 cases, plus the new job cases. **The principle, proven:** two claims race on one queued job (`Promise.all`), exactly one gets `running`; `complete` after `fail` changes 0 rows and creates no Asset; `fail` twice refunds once.
- Browser, one real Generate (2 generations): Waiting → Generating → two ads; the preview shows the first; the `src` contains `/image/authenticated/s--`; reload mid-generation shows the same states. Screenshots at 1440 px and 390 px.
- Failed path without spending: `check:provider`'s first case runs the real `runJob` on a throwaway user's queued job whose photo row has an `asset_id` Cloudinary doesn't know. The start is refused, the job ends `failed` with `refused: …`, no task id is saved and 0 credits are used; then the rows are deleted. In the browser, the seeded chats show the Failed tile and the new copy ("The ad failed · you weren't charged.").
- `curl` the poll route for another user's message id → 404, same body as a random uuid.
- Prisma Studio: 2 Generations `succeeded` with `providerTaskId`, `startedAt`, `finishedAt`; 2 `result` Assets with `parentId` = the photo; `Chat.selectedAssetId` = the first result; `UsageMonth.used` unchanged.
- Cloudinary Media Library: `generations/<id>` × 2, type `authenticated`, tag `admuse-result`.

## Risks and open questions

- **No spend cap until lesson 10** *(accepted with cost 0)*: a signed-in user can press Generate as often as they like, and each press spends 2 real Image Generation credits. Cloudinary's add-on quota is the only ceiling. Keep the app local until lesson 10.
- **The Image Generation add-on must be active** on the account and the API key needs upload permission; `check:provider` reports which one is missing (403 vs temporary result).
- **2K cost:** if `check:provider` shows more than 1 credit per image at 2K, I stop and ask (1K is the fallback).
- **Stuck `running` jobs** after a dev-server restart stay "Generating" until the lesson 12 sweeper. During development, `npm run dev` restarts on server-code edits, so expect this while building; the fix is to wait for jobs to finish before editing `lib/jobs/`.
- **`after()` on a host:** the job needs about 90 s after the response. Fine on `next dev` / `next start`; a serverless deploy needs `maxDuration` ≥ 120 s (no deploy in this plan).
- **Auto model output varies:** `balanced_fast` may pick different models on different requests, so two variations can look quite different. That's acceptable for variations; pin a model id later if not.
- **Rename and `asset_id`:** I expect the rename to keep the `asset_id`; the job reads it back after the rename either way.

## Result

Shipped: Generate on `/` saves the chat with 2 queued jobs (cost 0), opens `/c/<id>`, and runs the jobs in `after()`. Each job claims itself by compare-and-set, starts one `image_to_image` (never re-sent), checks the task every 2 s, renames the result to `authenticated` at `generations/<id>` and saves it as a result Asset in the same transaction that marks it succeeded. The chat polls `GET /api/messages/<id>/ads` every 2 s, so each tile goes Waiting → Generating → ad or Failed on its own, and a reload shows the same states. The first ad to finish is selected. In the browser, 2 ads took 27 s and 30 s. Spent 3 real generations (budget 3) plus 2 refused starts.

Differences from the plan, and why:

- **Cost per image: about 8 Image Generation credits, not 1.** `balanced_fast` picked `gpt-image-2.5-flare-edit` at 2K; the account's counter went 13 → 29 of 50 over the browser's 2 ads (inferred: the task didn't report credits and the usage report lags a day). The user chose `economy_fast` with 2K kept; its price is unmeasured until the next real Generate.
- **Step order:** jobs and `check:db` (no network) moved before `check:provider`, whose refusal case runs the real `runJob`.
- **`check:provider` drives the real runner** on a throwaway user's rows, instead of calling the Cloudinary functions alone, so it proves the whole job path; the refusal case doubles as the free "Failed" check.
- **`findResult`/`makePrivate` became one `finalizeResult`** (read private → else read public and rename → read again), used both after a completed task and to look for an unknown start.
- **The preset's tags don't apply either**: results are tagged `image-to-image`, not `admuse-result`. The rename still makes them private.
- **Job code imports Prisma** (`lib/jobs/transitions.ts`), not only `lib/data/`; every transition still takes `userId`.
- **Signed out, the route is never reached:** the proxy answers `/api/…` with a 307 to sign-in, before `requireUserId()`'s 404.
- **`check:db`'s seeded-chat count** now accepts at least 5, because `SEED_USER_ID` is a real account that made chats in plan 06.
- **`npm test` needs Node 24** (`nvm use`); under Node 22 the test file can't import `.ts`.

One prompt that would have done this in one pass: *"Lesson 7, plan and build: Generate makes 2 ads with Cloudinary image_to_image (async, auto model economy_fast, 3:4 2K, our preset, public id generations/<id>), jobs in after() moved only by compare-and-set and never re-started, results renamed to authenticated and saved as child Assets in the complete transaction, a per-message status route polled every 2 s. Cost 0 until lesson 10. Budget 3 generations; balanced_fast costs about 8 credits an image."*

## What we learned

A job row with a status column is a queue, a ledger and a lock at once: every change says which status it expects, so two runners, a retry or a late answer can never do the work twice, and the database proves it in three lines of a race test. Calling a paid API safely means never asking twice: when we don't know whether a start reached Cloudinary, we look for the result at the public id we chose instead of sending it again. And price is a runtime fact, not a doc fact: "auto" picked a model that cost eight times what we assumed, which only a real, budgeted run showed.
