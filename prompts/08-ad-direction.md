# 08 · Ad direction

Status: done

<!-- review → approved → done, or dropped. Only the user approves. -->

**Request:** "Make short prompts produce great ads. Wrap whatever the user types, even three words, in our own ad direction kept in one place on the server, covering the product kept exactly as photographed, the scene, lighting, camera and composition with clear space for a headline, and no added text or logos. Give each variation its own creative direction so the ads look different, and save the exact prompt we send with each image so we can explain any result."

## Goal

A user types "summer perfume ad", or a full paragraph, and presses Generate. Each variation goes to Cloudinary inside a full art-direction brief we wrote: keep the product exactly as photographed, a scene, lighting, a camera and a composition that leaves calm space for a headline, and no added text or logos. Each variation gets its own creative direction (clean studio, lifestyle, bold colour, low-key), so two ads from one prompt look clearly different. The user's words still win: if they name a beach, the ad is on a beach. The exact text sent for each image is saved on its `Generation` row before it is sent, so any result, including a failed one, can be explained from the database.

## Out of scope

- **Showing the direction in the UI.** No new label, pill or tile text. The studio looks the same; only the pictures change. Explaining a result means reading `Generation.prompt` in Prisma Studio.
- **Headlines.** This plan only makes room for one. Where the room is (top or left) is saved per ad, so the headline plan can place its text there without guessing.
- **A language model that rewrites prompts.** The frame is a fixed template (AGENTS.md: there is no language model). Rejected: the cost, the latency and a second paid provider.
- **Letting the user pick a direction.** That would be a new control, and the chat has no editor panels.
- **Edit, Background, Remove.** They aren't connected yet; when they are, they reuse the shared rules (product kept, no added text) from the same module.
- **Backfilling old rows.** Jobs made before this plan keep `prompt` NULL. Changing old data needs its own approval.

## Decisions

- **One Generation column for the prompt** *(user's choice)*: `Generation.prompt` (text, nullable, CHECK 1 to 4000 characters), written in the same transaction that queues the job. NULL means "queued before plan 08". Rejected: relying on Cloudinary's `prompt` context metadata (it only exists for results that succeeded, and reading it costs an Admin API call).
- **The runner sends what is saved, not what it rebuilds** (default). `run.ts` reads `job.prompt` and passes it to `startGeneration` unchanged. Recording first, then sending the record, is what makes "the exact prompt we sent" true by construction. A queued job with no saved prompt (one left over from before the migration) fails with `no saved prompt` (cost 0, nothing billed) instead of sending text nobody recorded.
- **Headline space varies by direction** *(user's choice)*: studio and bold colour keep the **top third** clear; lifestyle and low-key keep the **left 40 %** clear. One side per direction, never "wherever".
- **So the direction is saved too: `Generation.direction`** (default, flagged for approval). It is text, nullable, CHECK `^[a-z]+(-[a-z]+)*-v[0-9]+$`. The headline plan needs to know where each ad's clear space is. The key (`studio-v1`) is the handle code looks that up by; the stored prompt is the full record. A direction whose wording or headline side changes gets a new key (`studio-v2`) and the old entry stays in the list, so an old row never means something new. This works like the migrations folder: add to it, never edit what's there. Rejected: storing `headlineSpace` alone (it answers one question; the key also groups results by direction) and parsing the side out of the prompt text (fragile).
- **Four directions, in this order** (default; the wording is in Design and easy to change in review). Free makes 2 variations, so the first two are the most different from each other:
  1. `studio-v1`: clean studio · headline space **top**
  2. `lifestyle-v1`: in its natural place · headline space **left**
  3. `bold-colour-v1`: graphic colour block · headline space **top**
  4. `low-key-v1`: dark and premium · headline space **left**
- **Variation n always gets direction n** (default). Deterministic: a retry or a repeat press gets the same prompt. The trade-off: every Free Generate pairs studio with lifestyle. Rejected: rotating directions per message (more variety over time, but harder to explain and to compare one prompt against another).
- **The user's words come first and win.** The brief sits near the start of the prompt (models weigh early text more), and the scene line says "where the brief names a setting, mood, season or props, follow the brief instead". The direction fills in what the brief leaves open. This is a request to the model, not a guarantee; the real check tests it with a detailed prompt.
- **Cleaning the user's words** (default): trim, collapse whitespace, drop trailing full stops (as today), and turn `[1]`-style tokens into plain numbers, so user text can never point at a reference image. Length is already capped at 500 by `createChat`'s zod schema.
- **Where it lives:** `lib/actions/ad-direction.ts`, the one place that holds the frame and the directions. `lib/actions/generate.ts` keeps the cost; its `adPrompt` moves to the new file. It is server code because only server modules import it, and the browser sends only its own words. No `server-only` import: it would throw under `node --test` and `tsx`, and the text isn't secret, only ours to control.
- **Prompt limit: our own 4000-character cap.** The Cloudinary docs don't state one (checked the Image Generation guide; the API reference page returned an empty stub). A 500-character brief makes about 1,800 characters in total. If Cloudinary refuses a long prompt, the start is a 4xx refusal: the job fails and nothing is billed (plan 07).
- **No `seed`** (default). Cloudinary's auto `economy_fast` picks models that silently ignore it, so it would be a claim we can't keep.
- **Real check through a script, not the browser** (default): `npm run try:prompt -- "<words>"` uploads a stock product photo as the seed user's private upload, saves a real chat with `createChatWithPhoto` (the same transaction as the app), runs the jobs, and prints the chat URL and both saved prompts. You can then open `/c/<id>` and look at the ads. It asks before spending, like `check:provider`. The chats it makes stay (they're for looking at); delete them in Prisma Studio when done.

## Context

- Read: `AGENTS.md`, `lib/actions/generate.ts`, `lib/jobs/{run,transitions}.ts`, `lib/cloudinary/{generation,urls}.ts`, `lib/data/chats.ts` (`createChatWithPhoto`), `app/(app)/(studio)/actions.ts`, `prisma/schema.prisma` and the `init` migration's CHECKs, `docs/data-model.md` (§3 Generation), `prompts/07-generate-ads.md`, `scripts/check-provider.ts`, `lib/validation.test.mjs`, `node_modules/server-only/package.json`.
- Docs read: Cloudinary Image Generation guide (`https://cloudinary.com/documentation/image_generation_addon`). Reference images are addressed as `[1]`; examples ask for "vast empty copy space on the left side" for text overlays; `seed` is per model and silently ignored by many; the response doesn't echo the prompt, but results carry it as `prompt` context metadata; no documented prompt length limit, negative prompt or prompt enhancement.
- Skills: `cloudinary-docs` (above). At build: `prisma-cli` (`migrate dev --create-only`), `prisma-client-api`.
- Builds on plan 07 (the job runner, `startGeneration`, `createChatWithPhoto`) and plan 05 (CHECKs in SQL, `check:db`).

## Design

- **Principle:** *record the request before you make it* (a write-ahead record). The exact text is decided once, inside the transaction that creates the job, and the network call sends that saved text. The database then explains every image, and a retry can't drift from what was billed. The creative policy sits in one module (*single source of truth*), so changing how ads look is one file and one new key, not a hunt through the runner.
- **Data:** migration `generation_prompt` (`--create-only`, then the CHECKs added by hand):
  ```sql
  ALTER TABLE "Generation" ADD COLUMN "prompt" TEXT, ADD COLUMN "direction" TEXT;
  ALTER TABLE "Generation" ADD CONSTRAINT "Generation_prompt_length"
    CHECK ("prompt" IS NULL OR char_length("prompt") BETWEEN 1 AND 4000);
  ALTER TABLE "Generation" ADD CONSTRAINT "Generation_direction_key"
    CHECK ("direction" IS NULL OR "direction" ~ '^[a-z]+(-[a-z]+)*-v[0-9]+$');
  ALTER TABLE "Generation" ADD CONSTRAINT "Generation_direction_needs_prompt"
    CHECK ("direction" IS NULL OR "prompt" IS NOT NULL);
  ```
  Adding nullable columns without defaults only changes Postgres's catalog: no table rewrite, no long lock, existing rows untouched. The CHECKs scan the table once (every existing row passes, since both columns are NULL). No index: nothing filters by them. `docs/data-model.md` §3 gets the two columns.
- **The frame** (`lib/actions/ad-direction.ts`), one sentence per concern, in this order:
  ```
  Advertising photograph of the product in [1].
  Brief: {user words}.
  Product: keep the product exactly as it appears in [1], with the same shape, proportions, colours, materials, label and printed text; do not redraw, restyle or re-letter it.
  Scene: {direction.scene}; where the brief names a setting, mood, season or props, follow the brief instead.
  Lighting: {direction.lighting}.
  Camera: {direction.camera}.
  Composition: the whole product in frame with room on every side, {direction.placement}; {headline space} is calm and empty, kept free for a headline.
  Finish: photorealistic premium commercial product photography, true-to-life colour, crisp focus on the product.
  No added text, letters, numbers, logos, watermarks, signs or price tags anywhere; only the product's own label.
  ```
  Headline space: top = "the top third of the frame"; left = "the left 40 % of the frame".

  | Key | Scene | Lighting | Camera | Placement · space |
  |---|---|---|---|---|
  | `studio-v1` | a seamless studio backdrop in a soft colour that complements the product, on a smooth matching surface | a large soft key light from the upper left with gentle fill and a soft natural shadow under the product | at product height, 85 mm lens look, the whole product sharp | centred in the lower half · top |
  | `lifestyle-v1` | a real, tasteful place where this product is naturally used, with a few relevant props | warm natural window light from the side, soft shadows | a three-quarter view, 50 mm lens look, shallow depth of field with the background softly blurred | in the right half · left |
  | `bold-colour-v1` | a bold, saturated solid-colour backdrop and surface chosen to contrast with the product | hard direct light that casts one crisp, defined shadow | slightly above, looking down at about 30 degrees | in the lower half, slightly right of centre · top |
  | `low-key-v1` | a deep, dark backdrop and a glossy dark surface with a subtle reflection | low-key light with a rim light tracing the product's edges | a slightly low angle that makes the product look substantial | in the right half · left |

  Exports: `DIRECTIONS` (the ordered list; old keys stay), `directionFor(variation: number)` (1-based), `adPrompt(userWords, direction)`, `PROMPT_MAX = 4000`, and `headlineSpace(key)` for the headline plan.
- **Flow** (Generate on `/`; only steps 4 and 7.3 change):
  1. Browser → `createChat({ publicId, prompt, variations, idempotencyKey })`. The browser sends only the user's words.
  2. `requireUserId()` → zod (prompt 1 to 500) → variations ≤ the plan's limit.
  3. **[network call]** `confirmUpload` (unchanged).
  4. **[transaction]** User → Chat → upload Asset → Message (the user's words, as today) → UsageMonth → N Generations, each with `direction = directionFor(n).key` and `prompt = adPrompt(words, directionFor(n))`. A repeat press hits P2002 and writes nothing, so the saved prompts never change.
  5. `after(runJobs)`, `refresh()`, `redirect` (unchanged).
  6. Runner: claim (unchanged) → read the job **including `prompt`** (instead of the message text).
  7. If `prompt` is NULL → **[transaction]** fail `no saved prompt`. Otherwise **[network call]** `startGeneration({ prompt: job.prompt, … })`, sent exactly as saved. Everything after is plan 07.
- **Invariants:**
  1. *Ownership:* unchanged; the new columns are read and written only through the existing `userId`-scoped queries.
  2. *Credits:* unchanged (cost still 0 until lesson 10). A NULL-prompt failure refunds `cost` like any failure.
  3. *Idempotency:* the prompt is written with the job, under the same unique key; a repeat returns the existing jobs and their saved prompts.
  4. *Forward only:* the prompt is written at insert and never updated; no new transition.
  5. *No transaction across a network call:* the prompt is built in memory inside the existing transaction (no I/O); the network call still sits between transactions.
  8. *Deterministic public ids:* unchanged. Same job, same prompt, same public id, so the "look for the file" path still finds the right image.
  9. *Validate at every boundary:* user words already pass zod; the frame is ours; the database CHECKs the length and key shape; `adPrompt` throws if the result is over `PROMPT_MAX` (which can't happen with a 500-character brief, and a unit test proves it).
- **Failure modes:**
  - The transaction fails: no chat, no jobs, no prompts (all or nothing, as today).
  - The server dies after the commit: the jobs are queued with their prompts; a repeat press re-kicks them and they send the saved text.
  - Cloudinary refuses the longer prompt (an undocumented limit, a content check): a 4xx refusal, the job fails with the reason, nothing billed, and the prompt stays on the row to explain it.
  - The model ignores part of the direction (adds text, crowds the clear space): nothing breaks; the saved prompt shows what we asked for, and the fix is a new direction version.
  - A queued pre-plan job without a prompt: fails with `no saved prompt`, cost 0.
- **Trade-offs:**
  - *Store the full prompt (about 1.8 KB per image) vs store only the user's words plus the direction key and rebuild.* Chosen: store it. Rebuilding explains a result only if the frame never changed since; storage is cheap and the record is exact.
  - *Fixed directions vs a language model writing a fresh brief each time.* Chosen: fixed. Predictable, free, testable with `node --test`. Rejected because the project has no language model, and a second paid call per image breaks the cost rules.
  - *Varying headline sides (your choice) vs one fixed side.* Varying gives more variety, and the left side survives every crop of the 3:4 master (1:1, 4:5 and 16:9 crop top and bottom, not the sides). The top side gets thinner in 1:1 and nearly disappears in a 16:9 crop until the 16:9 fill plan. The cost: one more column so the headline plan can read the side.

## Cost

- Each user action: unchanged. Generate = 1 generation per variation (cost 0 in the ledger until lesson 10). The prompt is longer, but Cloudinary prices per image; whether a longer prompt makes auto pick a pricier model is checked below.
- This plan's real spend: **4 generations** *(user's choice)*. Two `try:prompt` runs, 2 variations each: one three-word prompt and one detailed prompt. I stop and ask if either run reports more than 1 Image Generation credit per image.

## Steps

- [x] 1. `lib/actions/ad-direction.ts` (frame, 4 directions, `directionFor`, `adPrompt`, `headlineSpace`) and `lib/actions/ad-direction.test.mjs`; `npm test` runs both test files. Remove `adPrompt` from `generate.ts`. (check: `npm test`. A 3-word brief includes every frame line; the 4 directions give 4 different prompts and keys, with spaces top, left, top, left; a 500-character brief stays under 4000; `[2]` in the brief comes out as `2`; output is deterministic; variation 0 or 5 throws.)
- [x] 2. Schema: `prompt String?` and `direction String?` on `Generation`; `npx prisma migrate dev --create-only --name generation_prompt`, add the three CHECKs, apply, `npx prisma generate`; update `docs/data-model.md` §3. (check: `npx prisma migrate status` clean; a second `migrate dev` plans nothing.)
- [x] 3. `createChatWithPhoto` writes `prompt` and `direction` per job. `run.ts` reads `job.prompt`, sends it as is, and fails `no saved prompt` when it is NULL. (check: `npm run typecheck`, `npm run lint`.)
- [x] 4. `check:db`: the saved prompts start with the frame, contain the user's words, and differ per job; a repeat press leaves them unchanged; the database refuses a 4001-character prompt and a `Bad Key` direction (P2039 / 23514); a runner on a NULL-prompt job fails it with `no saved prompt` and makes no network call. (check: `npm run check:db` all ✅.)
- [x] 5. `scripts/try-prompt.ts` + `npm run try:prompt`: asks first, uploads the stock photo for `SEED_USER_ID`, `createChatWithPhoto` (2 variations), `runJobs`, prints the chat URL, each job's status, direction, credits and saved prompt. (check: a run without `--yes` that you decline spends nothing.)
- [x] 6. Real check, 4 generations: `npm run try:prompt -- "summer perfume ad"` (perfume photo), then a detailed prompt naming a place, e.g. `"Sneaker on wet city pavement at night, neon reflections, rain"` (a stock sneaker photo). Screenshot both chats at 1440 px; compare the variations. (check: below.)
- [x] 7. `npm run build`, `npm run check:provider` (the free refusal case only, to confirm the runner still fails cleanly), close-out.

## Files

- Create: `lib/actions/ad-direction.ts`, `lib/actions/ad-direction.test.mjs`, `prisma/migrations/<ts>_generation_prompt/migration.sql`, `scripts/try-prompt.ts`.
- Change: `lib/actions/generate.ts` (drop `adPrompt`), `lib/data/chats.ts` (write prompt and direction), `lib/jobs/run.ts` (send the saved prompt), `prisma/schema.prisma`, `docs/data-model.md`, `scripts/check-db.ts`, `scripts/check-provider.ts` (its queued job gets a saved prompt), `package.json` (`test`, `try:prompt`), `prompts/README.md`.

## Acceptance criteria

- WHEN a user presses Generate with any prompt of 1 to 500 characters, THE APP SHALL save on each job the full prompt it will send, built from the user's words and that variation's direction, in the same transaction that queues the job.
- WHEN a job starts, THE APP SHALL send Cloudinary exactly the saved prompt, byte for byte.
- WHEN one Generate makes 2 or 4 variations, THE APP SHALL give each a different direction, in the fixed order studio, lifestyle, bold colour, low-key.
- WHEN the user's words name a setting, mood, season or props, THE PROMPT SHALL tell the model to follow the brief over the direction's scene.
- WHEN any job (succeeded, failed or refused) is read, THE DATABASE SHALL show its prompt and direction key, except for jobs made before this plan.
- WHEN the same Generate press repeats, THE APP SHALL create nothing and change no saved prompt.
- WHEN a queued job has no saved prompt, THE RUNNER SHALL fail it without calling Cloudinary.

## Verification

- `npm test`, `npm run lint`, `npm run typecheck`, `npm run build`, `npx prisma migrate status`.
- `npm run check:db`: prompts saved per job and unchanged on a repeat (**the principle**: the record is written before the call and never rewritten); CHECKs refuse a bad length and a bad key; a NULL prompt fails without a network call.
- `npm run check:provider` (refusal case only, free).
- Real, 4 generations: the two `try:prompt` runs. For each ad I report: does the product match the photo (shape, label); is the stated space (top or left) clear; is there any added text or logo; do the two variations look clearly different; did the detailed prompt's wet pavement and neon win over the studio and lifestyle scenes. Screenshots of `/c/<id>` at 1440 px, the model and credits per image from the runner log, and each saved prompt from Prisma Studio.

## Risks and open questions

- **Prompt adherence is probabilistic.** Cheap `economy_fast` models may ignore "no text" or the clear space. If the real check shows it, the options are a new direction version with stronger wording, or a model preference change (which costs more), and that is your call.
- **A longer prompt may change auto's model pick or price.** It is checked in step 6; I stop if it exceeds 1 credit per image.
- **The prompt limit is undocumented.** About 1,800 characters at most is well under what image models usually take; a refusal fails cleanly and costs nothing.
- **`g_auto` crops** keep the subject, not the clear space; the top space can get thin in 1:1. The headline plan should check this against real crops.
- **Free always pairs studio with lifestyle.** If that feels samey over many chats, rotating per message is a small later change (the key is saved either way).

## Result

Shipped: every Generate saves, per job and inside the queuing transaction, the exact prompt and a versioned direction key; the runner sends only the saved prompt (a job without one fails with no network call). The frame and directions live in `lib/actions/ad-direction.ts`. Migration `20261129104133_generation_prompt` adds `Generation.prompt` and `Generation.direction` with three CHECKs. `npm run try:prompt` runs a real 2-variation Generate through the app's path.

How it differed from the plan, and why:

- **Frame 2 and `-v2` keys** *(user's choice, +4 generations)*. The first real check showed frame 1 made the economy model *draw* our own words: a sneaker with no text in its photo got a tag reading "Keep" (from "keep the product exactly…") and an invented badge. Frame 2 never says "keep", "label", "printed text" or "re-letter", and states the rule as "The image is clean: no writing, lettering, captions, logos, badges or watermarks are added anywhere". The re-run sneaker ads had no added text. Frame 1 and the `-v1` keys stay for the 4 rows saved with them, and a unit test pins `studio-v1` to its saved text.
- **Frames are versioned too, not only directions.** A key now names a direction *and* the frame around it, so "one key, one wording" holds.
- **`SENT_PROMPT_MAX`** instead of `PROMPT_MAX` (which already means the user's 500 characters in `lib/validation.ts`). `createChat` also refuses words that tidy to nothing ("...").
- **No studio screenshots**: the UI didn't change; I reviewed each ad from its signed 4:5 rendition instead.

Real check, 8 generations (all `flux-2-flash-edit`, 13 to 20 s each):

| Run | Studio | Lifestyle |
|---|---|---|
| v1 · "summer perfume ad" | product and script kept; small "eau de toilette" line garbled; **a studio light on a stand** in the clear top third | warm window light, product right, left side calm; small print garbled |
| v1 · sneaker, wet street at night | brief won (rain, neon); **invented badge "keINNR"**; studio light again | brief won; **added tag "Keep"** and a fake label |
| v2 · "summer perfume ad" | **all black** (1536×2048 PNG, 93 KB, 99 % black), marked succeeded | as v1; no added text |
| v2 · sneaker, wet street at night | no added text ✅; **light on a stand and a paper sweep set up in the street** | no added text ✅, product identical, brief won, left side fairly calm |

What holds: the product's shape and colours are kept; the brief wins over the direction's scene; studio and lifestyle look clearly different; v2 stopped the invented text. What doesn't yet: the studio direction draws photo-set equipment (in 3 of 3 readable images); small print on labels gets re-lettered (a limit of this model); and the provider can return a blank image that we count as a success.

Cost: about **1.5 to 2 Image Generation credits per image**, not the 1 the plan assumed (the counter went 37 → 49 of 50 over 6 to 8 images; tasks don't report `used_by_request`, and plan 07 saw the counter lag). The account has 1 credit left this cycle.

One prompt that would have done this in one pass: *"Plan 08: wrap the user's words in a fixed frame in `lib/actions/ad-direction.ts` (product identical to [1], scene, lighting, camera, composition with clear headline space, a clean image). Never write the words keep, label, text or studio in it: the economy model draws them. Four versioned directions (studio, lifestyle, bold colour, low-key; space top/left/top/left), variation n gets direction n. Save the exact prompt and the key on Generation in the queuing transaction (nullable, CHECKs); the runner sends only the saved prompt. Budget 4 generations at about 2 credits each."*

## What we learned

Record the request before you make it: because each job's exact prompt is written in the transaction that creates it and the runner sends only that text, every image, including the black one, can be explained from one row, and a retry can't drift from what was billed. Versioning the words (a key always means the same text) is what keeps that record meaningful after the wording changes, and it changed within the same afternoon. And a prompt is an input to a model, not a rule: telling a cheap image model what *not* to draw can make it draw exactly that, so prompt changes need a small real test, just like code.
