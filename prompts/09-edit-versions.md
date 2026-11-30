# 09 · Edit, Background, Remove and versions

Status: done

<!-- review → approved → done, or dropped. Only the user approves. -->

**Request:** "Make the Edit, Background and Remove pills work on the selected ad using the cloudinary skills. Every edit saves a new version linked to the one it came from, so the user can go back to any version and keep editing from there."

## Goal

In a saved chat, a user selects a finished ad and presses **Edit**, **Background** or **Remove**. Each pill puts the composer into that mode:

- Edit: "make the bottle matte black".
- Background: "a marble kitchen counter". The text is optional; left empty, Cloudinary picks a background that suits the product.
- Remove: "the shadow on the left".

They press the yellow action button. The request appears in the conversation, tagged "Edit of Ad 3", with one tile that goes from Waiting to Generating to done. The new image is its own private Cloudinary asset at `generations/<generationId>`, saved as a new `Asset` whose `parentId` is the version it came from. When it finishes, it opens in the preview. Under the large image, a **Versions** strip shows the ad's whole family, oldest first: the original and every edit made from it, at any depth, labelled V1, V2… with what each one did. Clicking any version opens it, and the next Edit, Background or Remove starts from that version, so a branch grows from there. The selection is saved, so a reload opens the same version.

## Out of scope

- **Charging.** Each job is written with `cost = 0`, as Generate is (plan 07). Lesson 10 adds the conditional charge for all four pills at once. The cost line still says "Uses 1 of your N left".
- **Generate inside a saved chat** (follow-up prompts) and **Retry failed** keep their "isn't connected yet" notice.
- **Removing the whole background** (a transparent cutout, `e_background_removal`). Remove takes out an object the user names *(user's choice)*.
- **Removing by region** (`e_gen_remove:region_…`). That needs a drawing tool, and the chat has no editor panels.
- Headlines, 16:9 fill, upscale, the sweeper (lesson 12), deleting failed or orphaned files.
- **Editing the seeded sample ads** (`sample/…` Unsplash placeholders). They aren't in Cloudinary, so the action refuses them with "Sample ads can't be edited."

## Decisions

- **Two engines, picked per pill** *(user's choice)*. `lib/actions/edit.ts` maps each pill to its engine and cost:

  | Pill | Engine | Cloudinary feature | Text | Price on Cloudinary |
  |---|---|---|---|---|
  | Edit | `image_to_image` | Image Generation API, the same path as Generate | required | about 2 Image Generation credits (`economy_fast`, plan 07) |
  | Background | `effect` | `e_gen_background_replace[:prompt_<words>];seed_<n>` (Beta) | optional | 230 transformations ≈ 0.23 credits (`cloudinary-transformations` skill cost table) |
  | Remove | `effect` | `e_gen_remove:prompt_<words>;remove-shadow_true` | required | 50 transformations ≈ 0.05 credits |

  Why: Edit is free-form, so it needs a general model. Background and Remove have purpose-built effects that keep the product's own pixels and change only the backdrop or the named object. That matters more for an ad than anything else (plan 08 saw `image_to_image` redraw a product and add a "Keep" tag). Rejected: `image_to_image` for all three. It needs one engine, but it redraws the whole picture and costs about 10 to 40 times more.
- **How an effect becomes a stored, private asset (the effect engine).** Cloudinary has no task API for these effects. They are transformations, made the first time their URL is requested. So the job does this:
  1. Builds the **signed** URL `…/image/authenticated/s--…--/e_gen_…/generations/<source>.png` with our API secret. Strict transformations allow it because it's signed.
  2. Requests it every 2 s. While Cloudinary is making it, the answer is `423`. A `4xx` with `X-Cld-Error` is a failure (AGENTS.md: silent failures show only there).
  3. On `200`, **uploads that URL** to `generations/<generationId>` with `type: authenticated`, `overwrite: false` and the `admuse_results` preset.
  4. Reads the result back with the Admin API through the existing `finalizeResult`, which validates it with zod.

  Why this keeps invariant 10 without a task id: the derived image is identified by its URL, so asking again for the same URL never makes or bills it twice. The upload goes to a fixed public id with `overwrite: false`, so it is safe to retry. The URL has an explicit `.png` and no `f_auto`, because `f_auto` would make one AI derivation per browser format and re-bill each one (AGENTS.md: double billing). Rejected:
  - An incoming transformation on upload: one call, but a repeat during `pending` could bill twice.
  - `explicit` with an async eager transformation: two calls and a webhook, for the same result.
- **Background's seed comes from the press** (default). The seed is a number made from the browser's idempotency key for that press of the button. A repeat or retry of the same press makes the same URL and pays nothing more. Two presses of Background give two different backgrounds. Without a seed, the same words on the same ad would return the same cached image. The key is known before the insert, so the seed goes into the saved effect string and never changes for the job's whole life.
- **Remove also removes the object's shadow** (default, `remove-shadow_true`). Product ads rarely want a shadow left behind.
- **One place writes every request** (AGENTS.md: `ad-direction.ts` is the only code that writes what we ask the image model). It gains:
  - `editPrompt(words)`, frame `edit-v1`: "Edit of the advertising photograph in [1]. Change: {words}. Change only what is asked; the product, its shape, colours and markings, the scene, lighting, camera and framing stay exactly as they are in [1]. The image is clean: no writing, lettering, captions, logos, badges or watermarks are added anywhere." It follows plan 08's lesson: it describes the clean image and never says "keep", "label" or "text".
  - `backgroundEffect(words, seed)` and `removeEffect(words)`. They return the effect string. The user's words are first cleaned for a URL parameter: `,` `;` `:` `/` `_` `(` `)` `%` `?` `#` `\` become spaces, and the result is cut to 200 characters. A cleaned Remove that is empty is refused at validation.
  - All three are unit-tested in `ad-direction.test.mjs`.
- **What is saved on the job.** The job is written in the transaction that queues it, and the runner sends only what was saved (plan 08's rule):
  - `Generation.prompt` holds the exact request: the full prompt for Edit, and the effect string (`gen_background_replace:prompt_a marble counter;seed_48213`) for Background and Remove.
  - `Generation.direction` is **inherited from the source ad** (default). An edit keeps its ad's headline space (top or left), so the headline plan works on every version.
  - `docs/data-model.md` gets a one-line note on both meanings. There is no schema change.
- **The source must be a finished ad in this chat** (invariant 1). The action finds the `Asset` by `generationId = adId AND chatId AND userId AND kind = 'result'`. A succeeded job is the only kind that has one. Anything else gets "That ad isn't available." Edits of edits work the same way: any version can be a source.
- **Selection is saved** (default). A free `selectAd(chatId, adId)` action runs `UPDATE Chat SET selectedAssetId … WHERE id AND userId`. The composite "same chat" foreign key refuses an image from another chat. The studio calls it when a version or tile is clicked, without waiting for the answer. A reload therefore opens the version the user went back to. It also makes the server's auto-select by compare-and-set (`complete` in `transitions.ts`) compare against the user's real pick. The browser mirrors that rule: when a version finishes, the preview switches to it only if it still shows the version it came from.
- **Versions strip** *(user's choice)*:
  - It sits in the preview under the large image and shows the selected ad's family. That is its root ad (V1) and every descendant, in the chat's creation order.
  - Each version is a 72 px `AdTile` with its label ("V2") and a caption: Original, Edit, Background or Remove. Pending versions show their Waiting or Generating state.
  - It appears only when the family has more than one version.
  - The existing variations row stays, now titled "Variations", and still appears only with more than one sibling.
  - Lineage is derived from `Ad.parentId` (the generation that made the source image, null for an upload). It is never stored as a number (data model §5: branches make numbers ambiguous).
- **The pills are composer modes** (default). Order: Generate (yellow), Edit, Background (`Wallpaper` icon), Remove (`Eraser` icon), Resize, New chat. The row wraps on phones, as it already can. Each mode sets three things:

  | Mode | Field icon | Placeholder | Action button |
  |---|---|---|---|
  | Edit | Pencil | "Describe your edit to Ad 3 · V2…" | "Apply edit" |
  | Background | Wallpaper | "Describe the new background, or leave it empty…" | "Replace background" |
  | Remove | Eraser | "What should we remove from Ad 3?" | "Remove it" |

  Pressing the active pill again returns to Generate. The preview keeps Edit, Resize and Download.
- **Status copy** (`status-line.ts`, action-aware): "Editing · about 30 s", "Replacing the background · about 30 s", "Removing it · about 30 s"; then "Here's the new version." or "The edit failed · you weren't charged."
- **Timing** (invariant 10): the same 90 s deadline from `startedAt`.
  - Each effect check has a 10 s timeout.
  - The upload from the URL has a 30 s timeout. A timed-out upload is never assumed to have failed: the next tick runs `finalizeResult`, which looks for the file.

## Context

- **Read:**
  - `AGENTS.md` and `docs/data-model.md` (§3 Message, Asset, Generation; §4; §5 Versions).
  - `prisma/schema.prisma`.
  - `prompts/07-generate-ads.md` and `prompts/08-ad-direction.md`.
  - `lib/actions/{generate,ad-direction}.ts`, `lib/jobs/{run,transitions}.ts`, `lib/cloudinary/{client,generation,urls}.ts`.
  - `lib/data/{chats,images,types,usage}.ts`, `app/(app)/(studio)/actions.ts`, `app/api/messages/[messageId]/ads/route.ts`, `app/(app)/(studio)/c/[chatId]/page.tsx`.
  - `components/studio/{chat-studio,preview-panel,composer,ad-tile,status-line,use-ad-updates,message-bubble}.tsx`.
- **Skills:** `cloudinary-transformations` (AI effects, costs, signed URLs, no `f_auto` on AI) and `cloudinary-docs` (both current: 1.1.0 and 1.2.0). At build: `cloudinary-upload` (upload from a URL to a fixed public id), `prisma-client-api`.
- **Docs read:**
  - [Generative background replace](https://cloudinary.com/documentation/generative_background_replace): Beta; optional prompt; `seed`; 423 while generating; not for fetched images.
  - [Generative remove](https://cloudinary.com/documentation/generative_remove): `remove-shadow_true`; `multiple`; non-transparent images only; avoid faces and hands.
  - The transformation reference pages for [`e_gen_background_replace`](https://cloudinary.com/documentation/transformation_reference_e_effect_gen_background_replace) and [`e_gen_remove`](https://cloudinary.com/documentation/transformation_reference_e_effect_gen_remove).
  - The Image Generation API (plan 07's reading, v1.5.0). It has only `image_to_image` and text-to-image, with no dedicated edit endpoints.
- **Builds on:** plan 07 (the job runner, `finalizeResult`, the poll route) and plan 08 (saved prompts, versioned frames).

## Design

- **Principle:** *immutable versions in a tree.* An edit never changes an image. It adds a new `Asset` whose `parentId` is the image it came from, so going back is only moving a pointer (`Chat.selectedAssetId`), and every version stays reachable. The second idea: *make a paid call idempotent by naming its result.* The effect's URL and the job's public id are both deterministic, so a retry finds the work instead of buying it again.
- **Data:** no schema change and no migration. The rows written:
  - `Message`: `action` `edit` | `background` | `remove`; `text` (required for edit and remove, optional for background); `sourceAssetId` = the version; `photoAssetId` null; `idempotencyKey` the browser's uuid.
  - One `Generation` per message: same `action` and `sourceAssetId`, `cost 0`, `prompt` and inherited `direction`, key `<key>:1`.
  - At completion, a `result` `Asset` with `parentId` = the source.
  - `Chat.updatedAt` is bumped; `Chat.selectedAssetId` is set by `selectAd` or by completion.
  - All existing CHECKs fit: `(action = 'generate') = (sourceAssetId IS NULL)`, `action NOT IN ('generate','edit') OR text IS NOT NULL`, and the direction key format.
- **Flow** (Edit, Background or Remove on `/c/<chatId>`):
  1. Browser: `editAd({ chatId, adId, action, text, idempotencyKey })`, with a new key for each press.
  2. Server action (`app/(app)/(studio)/actions.ts`): `requireUserId()` → zod (uuids, action enum, text ≤ 500; Edit and Remove need text that cleans to something) → `queueEdit(userId, input)`.
  3. **[transaction]** `queueEdit` (`lib/data/edits.ts`):
     1. Refuse a tombstoned user.
     2. Find the source Asset by `generationId, chatId, userId, kind: result`. Not found → `not_found`; a `sample/` id → `sample`.
     3. Read the source's `direction`.
     4. Create the Message.
     5. Insert this month's `UsageMonth` row if missing.
     6. Create 1 queued Generation with its `prompt` (Background's seed from the press's key).
     7. Bump `Chat.updatedAt`.
     8. A repeat (P2002 on the message key) returns the earlier message's still-queued job.
  4. `after(() => runJobs(userId, jobIds))`, `refresh()`, return `{ ok: true }`. The page re-renders with the new message; `useAdUpdates` starts polling it.
  5. Per job (`lib/jobs/run.ts`), after `claim` and reading `action`, `prompt` and the source's `publicId` and `cloudinaryAssetId`:
     - **`generate` | `edit`:** the existing plan 07 path: `startGeneration` **[network call]**, never re-sent → `saveTask` → check every 2 s → `finalizeResult` → `complete`.
     - **`background` | `remove`** (`lib/cloudinary/effects.ts`): every 2 s until the deadline:
       1. `checkEffect(url)` **[network call]**, a HEAD request on the signed effect URL: `423` waits; `200` goes on; `4xx` fails with `X-Cld-Error`; a timeout or `5xx` asks again.
       2. On `200`: `storeEffect(url, publicId)` **[network call]**, the upload from that URL, safe to repeat.
       3. `finalizeResult(publicId)` **[network call]**.
       4. `complete` **[transaction]**.
       At the deadline: one last `finalizeResult`, then `complete` or `fail` **[transaction]**.
  6. `complete` (unchanged) makes the result Asset with `parentId` = the source and auto-selects it only if the chat still shows the source.
  7. The poll route returns the ad, now with `parentId` and `action`. The studio updates the tile and the Versions strip, and switches the preview if it still shows the parent.
- **Invariants:**
  1. *Ownership:* the action, `queueEdit`, `selectAd` and the poll all filter by `userId`. The source is looked up by `userId` and `chatId`. Someone else's ad or chat, or a missing one, gets the same "That ad isn't available."
  2. *Credits in a transaction:* the cost is 0, so `used` is unchanged and still equals the ledger. Lesson 10 adds the charge inside `queueEdit`'s transaction.
  3. *Idempotency:* the Message key, then `<key>:1` on the job. A repeat writes nothing and only re-kicks a queued job. Effect URLs and result public ids are deterministic, so a re-request never re-bills.
  4. *Forward only:* unchanged; every transition is a compare-and-set in `transitions.ts`.
  5. *No transaction across a network call:* `queueEdit` makes no network call (the source is already in our database). The runner keeps the transaction → network call → transaction pattern.
  6. *Immutable pixels:* **this plan's core.** Every edit is a new Asset with `parentId`; `overwrite: false` on the upload; only `Chat.selectedAssetId` changes in place.
  7. *Derive cheap, store expensive:* each AI result is stored once as its own asset. Crops and downloads of a version stay signed URLs, so `f_auto` on them never re-runs AI.
  8. *Deterministic public ids:* `generations/<generationId>` for every version.
  9. *Validate at every boundary:* the action input, the effect check's status and headers, the upload response and the Admin API read (zod), the poll answer in the browser.
  10. *Timeouts:* every call above. Image Generation starts are never re-sent. An effect has no "start" beyond its URL, and a repeat of that URL is a read of the same derivation.
- **Failure modes:**
  - **The source ad is gone or not yours:** the action refuses; nothing is written.
  - **The server dies after commit, before `after()`:** the job stays queued. The same key re-kicks it; otherwise the sweeper (lesson 12).
  - **The effect URL answers `4xx`** (an invalid prompt, an NSFW block, the object not found): `fail` with `refused: <X-Cld-Error>`, cut to 300 characters. A transformation Cloudinary refused bills nothing. See Risks for "object not found".
  - **The effect is still `423` at 90 s:** a last `finalizeResult`, then `fail`. If Cloudinary finishes later, the derived image sits on the source asset and is never shown. Nothing to clean up in our rows.
  - **The upload times out:** the next tick's `finalizeResult` finds the file (it is then renamed or read) or uploads again (`overwrite: false`, so harmless).
  - **The server dies mid-effect:** the job stays `running` until the sweeper. The sweeper can finish it by public id, or by asking for the effect URL again for free.
  - **`complete` fails after the upload:** the job fails at the deadline and the file is an orphan for the sweeper. The ledger stays right.
  - **`selectAd` fails:** the browser keeps its local selection; a reload shows the server's last one. Nothing is charged.
- **Trade-offs:**
  - *Purpose-built effects* vs *one engine*: they keep the product's pixels and cost far less, but add a second, small job path and a Beta feature. Chosen with the user.
  - *Copy the effect into its own asset* vs *show the effect URL directly*: two copies of the pixels (the derived image and the asset). But the result is a real version: it can be edited again, cropped with `f_auto` without re-running AI, and found by public id. AGENTS.md requires it: save every AI result before doing anything else to it.
  - *Lineage derived from `parentId`* vs *a stored version number*: numbers would collide across branches. "V3" is just the position in the family, computed on render.
  - *A Versions strip* vs *the conversation only*: more UI, but a long chat no longer hides where a version came from. Chosen with the user.

## Cost

- **Per user action, on Cloudinary:**
  - Edit: 1 Image Generation run (about 2 credits on `economy_fast`).
  - Background: about 230 transformations.
  - Remove: about 50 transformations.
  - AdMuse charges **0** until lesson 10; each pill will then be 1 generation (AGENTS.md).
- **Real spend in this plan's tests:** at most **1 Edit, 2 Backgrounds and 2 Removes**, about 2 Image Generation credits and 0.6 transformation credits:
  - Step 1's probe: 1 Background and 1 Remove, on one check image.
  - The browser check: 1 of each pill.
  - Refusal cases cost nothing, for example a missing public id or a refused effect.
  - I ask before spending more.

## Steps

- [x] 1. `lib/cloudinary/effects.ts`:
  - `effectUrl(sourcePublicId, effect)` (signed, `authenticated`, `.png`, no `f_auto`);
  - `checkEffect(url)` → `ready` | `waiting` | `refused` | `unreachable` (zod on headers);
  - `storeEffect(url, publicId)` (an upload from the URL with our preset, `type: authenticated`, `overwrite: false`, 30 s timeout).

  Probe (asks `yes` first, spends 1 Background and 1 Remove) on an uploaded check image. It confirms:
  - a HEAD starts the derivation and returns `423` until it's ready (if not, use GET);
  - `seed_<n>` works without a prompt;
  - what an unknown Remove object returns.

  (check: `npm run typecheck`; the probe prints status codes, timings and `X-Cld-Error`, then deletes its files.)

  **Found:**
  - HEAD starts the effect and answers `423` until it is ready: Background (seed only) took 29 s, Remove 19 s.
  - A seed works without a prompt.
  - Store, then a repeat of the store, then `finalizeResult`: all ok, and the result is already private.
  - **Signing:** Cloudinary checks the signature against the *decoded* transformation. `{ effect }` with a pre-encoded `%20` next to a `;` is refused (401), so `effectUrl` passes the plain words through `raw_transformation`, and the SDK writes the `%20` itself. That makes the saved effect strings plain text (`gen_remove:prompt_the cup;remove-shadow_true`).
  - Remove of an object that isn't there answers `200`: it would store an unchanged version (see Risks).
  - Spent: 1 Background, 1 Remove.
- [ ] 2. `lib/actions/ad-direction.ts`: `editPrompt` (`edit-v1`), `backgroundEffect`, `removeEffect`, `effectWords`, `seedFor(idempotencyKey)`. `lib/actions/edit.ts`: engine and cost per pill (0). (check: `npm test`. The cleaned words never contain `, ; : / _ ( ) %`; the seed is deterministic per key; empty Background words drop the prompt part; Edit has the clean-image line.)
- [x] 3. `lib/data/edits.ts`:
  - `queueEdit`: the transaction above, plus repeat handling;
  - `selectAd`;
  - `types.ts`: `Ad.parentId`, `Ad.action`, and `AssistantMessage.action`;
  - `chats.ts` maps them.

  `check:db` gains these cases, with no network:
  - an edit makes 1 message and 1 queued job with the source and its inherited direction;
  - a repeat key writes nothing new;
  - someone else's ad, an ad from another chat, a failed job's ad and a `sample/` ad are refused;
  - `selectAd` with another chat's ad is refused by the foreign key;
  - completing an edit makes an Asset with `parentId` = the source and auto-selects only while the source is selected;
  - an edit of an edit chains three deep.

  (check: `npm run check:db`)
- [x] 4. `lib/jobs/run.ts`: branch on `action`, add the effect loop. `scripts/check-provider.ts` gains free refusal cases: an effect on a missing public id → `failed`, no file, nothing billed. (check: `npm run check:provider` refusal part)
- [x] 5. `editAd` and `selectAd` server actions with `after(runJobs)`; the poll route returns `parentId` and `action`. (check: `npm run check:auth` counts 4 actions and 1 route)
- [x] 6. UI:
  - `chat-studio.tsx`: composer modes; submit calls `editAd`; switch to the new version on success; `selectAd` on click.
  - `preview-panel.tsx`: the Versions and Variations strips.
  - `status-line.ts`: the action copy.
  - `use-ad-updates.ts`: the zod shape with `parentId` and `action`.

  (check: lint, typecheck; one real Edit, Background and Remove in the browser, each from a different version, one of them branching from V1.)
- [x] 7. Verification below; screenshots at 1440 px and 390 px. *(The real Edit ran on 2026-11-30 on the new Cloudinary account; see Result.)*

## Files

- **Create:** `lib/cloudinary/effects.ts`, `lib/actions/edit.ts`, `lib/data/edits.ts`, `scripts/probe-effects.ts` (step 1, deleted at close-out or kept as `check:effects` if useful).
- **Change:**
  - `lib/actions/ad-direction.ts` and `ad-direction.test.mjs`;
  - `lib/jobs/run.ts`;
  - `lib/data/{chats,types}.ts`;
  - `app/(app)/(studio)/actions.ts`;
  - `app/api/messages/[messageId]/ads/route.ts` (shape only);
  - `components/studio/{chat-studio,preview-panel,status-line,use-ad-updates}.ts(x)`;
  - `scripts/{check-db,check-provider}.ts`;
  - `docs/data-model.md` (the meaning of `prompt` and `direction` for edits);
  - `prompts/README.md`;
  - `AGENTS.md` (at close-out, with approval).

## Acceptance criteria

- WHEN a user selects a finished ad and presses Apply edit, Replace background or Remove it THE APP SHALL save one Message and one queued Generation for that ad in one transaction and show a Waiting tile tagged "Edit of Ad N".
- WHEN an Edit runs THE APP SHALL send exactly one `image_to_image` request, with the source version's `asset_id` and the saved prompt, and never re-send it.
- WHEN a Background or Remove runs THE APP SHALL request only the signed effect URL saved for that job, and store the finished image at `generations/<generationId>` as a private asset.
- WHEN any edit succeeds THE APP SHALL save a new `result` Asset whose `parentId` is the source version, leaving the source unchanged.
- WHEN the selected ad has more than one version THE PREVIEW SHALL show a Versions strip with the original and every edit made from it, oldest first.
- WHEN a user clicks an earlier version THE APP SHALL save it as the chat's selection and apply the next Edit, Background or Remove to that version.
- WHEN an effect is refused, or no result exists by the 90 s deadline, THE APP SHALL mark the job failed with a short reason and show a Failed tile ("you weren't charged").
- WHEN the same press is repeated with the same key THE APP SHALL write nothing new and start nothing new.
- WHEN a user names an ad from another user or another chat THE ACTION SHALL refuse it exactly as it refuses a missing one.

## Verification

- `npm run lint`, `npm run typecheck`, `npm test`, `npm run build` (`check:auth` counts 4 server actions and 1 route handler).
- `npm run check:db`: every new case in step 3. **The principle, proven:**
  - an edit of an edit of an edit gives 4 Assets linked by `parentId`, the pixels columns of all earlier rows unchanged;
  - `selectAd` to V1 followed by an edit gives a second child of V1 (a branch);
  - a repeated key creates no second message.
- `npm run check:provider`: the effect refusal case (a missing public id → `failed`, no file).
- Probe output (step 1): HEAD status sequence, time to `200`, `X-Cld-Error` for a refused effect.
- Browser (1 Edit, 1 Background, 1 Remove):
  - each goes Waiting → Generating → done;
  - the preview switches to it;
  - the Versions strip grows V1…V4, including a branch from V1;
  - a reload keeps the selected version;
  - every `src` contains `/image/authenticated/s--`.
  - Screenshots at 1440 px and 390 px, including composer modes and the strip.
- Prisma Studio: 3 new Messages (`edit`, `background`, `remove`) with `sourceAssetId`; 3 Generations `succeeded` with the saved `prompt` (the full Edit prompt, then the two effect strings) and the inherited `direction`; 3 `result` Assets whose `parentId` chain matches the strip.
- Cloudinary Media Library: 3 new `generations/<id>`, all `authenticated`.

## Risks and open questions

- **Generative background replace is Beta.** Its behaviour or syntax may change. The probe in step 1 checks today's behaviour before anything is built on it.
- **Does a HEAD start the derivation, and does it answer `423` or hang?** Step 1 finds out; if HEAD doesn't trigger it, use GET. Either way a repeat doesn't re-bill.
- **Remove can damage the product** when the named object is part of it ("the ribbon bow" also took the bottle's cap). Seen in the browser check.
- **Remove with an object Cloudinary can't find** may return the image unchanged with `200` rather than an error. We would then store an identical "version". Step 1 checks it. If so, it stays a known limitation in v1, noted in the plan's Result; comparing pixels is out of scope.
- **The NSFW check** can blur a result that looks fine (docs). That shows up as a bad version, not a failure.
- **Two copies of each effect's pixels** (the derived image and the stored asset) cost Cloudinary storage. A later cleanup plan could delete the derived image with the Admin API.
- **Stuck `running` jobs** after a dev-server restart, as in plan 07, until lesson 12.

## Result

**Shipped:**
- Edit, Background and Remove are composer modes on the selected version.
- Each press saves a Message and one queued Generation with its exact request and the source ad's direction, then runs in `after()`.
- Edit goes to `image_to_image`, the plan 07 path.
- Background and Remove are signed effect URLs on the source. They are checked with HEAD until `200`, then uploaded to `generations/<id>` and read back by `finalizeResult`.
- Every result is a new `Asset` whose `parentId` is the version it came from.
- The preview has a **Versions** strip, V1… oldest first, built from `parentId`. Failed edits are left out because they made no image.
- Clicking a version saves `Chat.selectedAssetId` (`selectAd`), so a reload reopens it and the next edit branches from it.
- Cost is 0 until lesson 10.

**Verified:**
- `check:db`: 15 new cases, including a chain 4 deep, a branch from V1, earlier pixel rows unchanged, refusals, and the foreign key refusing another chat's image.
- `check:provider`: the effect refusal cases, free.
- `probe:effects`.
- Browser: a real Background (33 s) and a real Remove (21 s). The chain V1 → V2 → V3 shows in the strip, and the selection survives a reload. Every image is a signed `authenticated` URL.
- 1440 px and 390 px screenshots, `scrollWidth` 390.
- `check:provider --edit` on the new Cloudinary account (2026-11-30): one real Edit through `queueEdit` and `runJob`, start → check → rename → complete in 21 s (generated in 17 s by `flux-2-flash-edit`). The result is a child `Asset` at `generations/<id>`, 1536×2048 png, and its signed 4:5 rendition loads (HTTP 200).

**Spent:** 2 Backgrounds and 2 Removes (budget 2 and 2), about 0.56 transformation credits. 0 Edits: both Edit starts were refused with `429 rate_limit_error MG_00602` because the account's Image Generation quota was used up (51 of 50 this month). A refused start begins nothing, so neither was billed, and the jobs failed with "you weren't charged", as designed. Then, on the new account: 1 Edit (budget 1), about 2 Image Generation credits at `economy_fast`.

**Environment changes while closing (not code):** Cloudinary moved to a new account. `setup:cloudinary` created `admuse_results` there, and `check:uploads` passes 19 of 20; strict transformations still read as off. The plan 05 `create-db` database expired unclaimed on 2026-11-30, so a new one was created, the 2 committed migrations were applied, and it was reseeded. Rows from before the switch are gone with the old database.

**Differences from the plan, and why:**
- **Signing.** Cloudinary checks a signed URL against the *decoded* transformation. The SDK's `{ effect }` turns spaces into `_`, and it signs a pre-encoded `%20` next to a `;` wrongly (401). `effectUrl` uses `raw_transformation` with plain words instead, and the saved effect strings are readable text.
- **The seed comes from the press's idempotency key, not the job id.** The key exists before the insert, so the saved effect string is final when it is written.
- **Labels.** Originals are "Ad N"; members of a family are "Ad N · Vk". Edits are no longer numbered as new ads.
- **Failed edits stay out of the Versions strip.** Their tile reads "Ad N · failed edit".
- **The strips got 6 px of padding**, so the selected ring isn't clipped by the horizontal scroller.
- **Remove's quality.** `e_gen_remove` asked for "the ribbon bow" also took the bottle's cap and smeared its top. It suits objects in the scene, not parts of the product. Not a code issue; worth a hint in the placeholder later.

**One prompt that would have done this in one pass:** *"Plan 09: Edit on image_to_image; Background and Remove as Cloudinary effects (e_gen_background_replace with a seed from the press key, e_gen_remove with remove-shadow) signed through raw_transformation with plain words, polled with HEAD until 200, then uploaded to generations/<id>. Each result is an Asset child of its source. Add a Versions strip from parentId (failed edits excluded) and a saved selection. Cost 0. Check the Image Generation quota before budgeting an Edit."*

## What we learned

An edit that never changes an image turns "undo" and "branch" into nothing more than moving a pointer: every version is a row with a parent, and going back is one `UPDATE` of the chat's selection. Some paid calls have no task id at all, and the URL is the task: when the result is named by a deterministic, signed URL, asking again is a free read, so the job can retry safely without a ledger of starts. And a provider's quota is part of the system's state. The same refusal path that protects users from paying for a failure is what told us the account had run out.
