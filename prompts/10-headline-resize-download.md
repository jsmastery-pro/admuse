# 10 · Headline, resize and download

Status: done

<!-- review → approved → done, or dropped. Only the user approves. -->

**Request:** "Add a headline, resize and download to the preview using the cloudinary skills. Draw the headline on the image with a text overlay instead of saving a new file, make 4 by 5 a smart crop, and make 16 by 9 a generative fill that runs once and is reused after that. Give downloads a readable file name."

## Goal

In a saved chat, a user selects a finished ad (any version) and:

- **Headline.** They press **Headline** (in the preview or the composer row). The chat box changes to "Write a headline for Ad 2 · V3…", prefilled with the current headline. They type "Cold brew, reimagined" and press **Save headline**. The preview shows the words drawn on the ad, ink on a cream label, in the space the ad's direction left for them (top band or left column). Every format and every download carries it. Clearing the box and saving removes it. It's free and no new image is stored.
- **Resize.** 1:1 and 4:5 are smart crops (`g_auto` keeps the product in frame). When they pick 16:9 on a version that has never been extended, the preview says "16:9 extends the picture with AI · uses 1 generation." with an **Extend to 16:9** pill. Pressing it runs one generative fill job. The preview then says "Extending to 16:9 · about 20 s", and shows the wide ad when it lands. From then on 16:9 for that version is instant and costs nothing: it's a stored asset, reused for every view, headline change and download.
- **Download.** It saves the format on screen, headline included, as a JPG with a readable name: `cold-brew-on-marble-ad-2-v3-4x5.jpg` (the chat's title plus the label the studio shows).

## Out of scope

- **Charging.** The fill job is written with `cost = 0`, like every other job until lesson 10. Lesson 10 adds the conditional charge (AGENTS.md prices 16:9 fill at 1).
- **HD download and upscale** (Pro's `hd_download`). Downloads stay at the format's size (1080 px short side).
- **Headline styling choices** (font, size, colour, position picker). One style, placed by the ad's direction.
- **Headlines or fills on the seeded sample ads** (`sample/…` Unsplash placeholders). Both are refused with "Sample ads can't take a headline." / "Sample ads can't be extended." Their 1:1, 4:5 and 16:9 stay Unsplash crops, as now.
- **Showing headline changes in the conversation.** A headline is presentation data on the asset (data model §4, "Free actions"), not a message.
- The sweeper (lesson 12), and deleting failed or orphaned fill files.

## Decisions

- **Headline look: ink on a cream label** *(user's choice)*. Chakra Petch 700 (our display face, through Cloudinary's Google font syntax `Chakra%20Petch@google_<size>_700`), colour `ink` #0b0f1a, on a `cream` #faf6ed box with cream padding and a thin ink border, like our panels. Readable on any background. Rejected: plain ink text (unreadable on dark scenes), cream text with a shadow (weak on light scenes).
- **Headline placement comes from the ad's direction** (default). `headlineSpace(direction)` in `ad-direction.ts` already says where each direction left calm space; edits inherit their source's direction (plan 09), so every version knows. Sizes come from the format's short side, so every format looks alike:

  | Space | Gravity | Offset | Wrap width (`c_fit`) | Align |
  |---|---|---|---|---|
  | `top` (and unknown/none) | `north` | y = 6 % of height | 84 % of width | centre |
  | `left` | `north_west` | x = 6 % of width, y = 8 % of height | 36 % of width (16:9: 30 %) | left |

  Font size = 6.5 % of the short side (70 px at 1080). Wrapping is Cloudinary's `c_fit` with a pixel width (the only way text layers wrap, per the docs).
- **Headline rules** (default): 1 to 80 characters after trimming (the existing CHECK `char_length(headline) <= 80`); one line; letters and numbers in any language, spaces, and `. , ! ? ' ’ " & - – : ; ( ) % / + # $ € £`. Emoji are refused: Cloudinary's fonts have no emoji glyphs and delivery fails with "Failed rendering text" (docs). The text is URL-encoded, with `,` `/` `%` double-encoded as the docs require. Step 1's probe proves every allowed character signs and renders before anything else is built.
- **Typing it is a composer mode** *(user's choice)*. A fifth mode next to Edit, Background and Remove: `Type` icon, placeholder "Write a headline for Ad 2 · V3…", button "Save headline" ("Remove headline" when the box is empty and the ad has one). It doesn't use credits, so it stays enabled at 0 left. The preview's actions become Edit, Headline, Resize, Download.
- **The headline is drawn on delivery, never stored as pixels** (request). It lives in `Asset.headline` (the column exists; CHECK `kind = 'result'`). Every rendition URL adds the text layer after the crop, so a crop can never cut it, and changing the words only changes a URL. Rejected: storing a new image per headline. It would create versions for a free action and break "pixels are immutable" for no gain.
- **4:5 (and 1:1) are smart crops: `c_fill,g_auto`.** They already were (`lib/cloudinary/urls.ts`); this plan keeps them, puts the headline after them, and checks it. Ads are 3:4, so 4:5 trims about 6 % of the height and `g_auto` picks which band. Rejected: `c_auto,g_auto`, which may zoom in on the product and push the headline space out of frame.
- **16:9 is a generative fill, run once per version, then reused** (request; invariant 7).
  - Saved request (`ad-direction.ts`, the only code that writes what we ask the model): `fill-v1` → `b_gen_fill,c_pad,g_center,w_1920,h_1080`. The version is scaled to 1080 px high (810 px wide for 3:4) and the sides are generated. No prompt, so the scene simply continues. A reword would be `fill-v2`, never an edit of v1.
  - It runs as a job on plan 09's effect engine: HEAD the signed URL until 200 (423 while generating), upload it to `generations/<generationId>` (`overwrite: false`), read it back with `finalizeResult`, `complete`. The URL ends in `.png` with no `f_auto` (AGENTS.md: double billing).
  - The result is a child `Asset` of the version (`parentId` = the version, data model §3 "Fill and upscale results are child Assets"). It is **not** a new ad: it never appears in the conversation, the Variations or the Versions strip, and it's never auto-selected.
  - The 16:9 rendition is a signed crop of that stored fill (`c_fill,g_auto,w_1920,h_1080` + headline), so views, headline changes and downloads never re-run the AI.
  - "Once" is enforced by the database: the existing partial unique index `Generation_one_rendition_key` allows one queued, running or succeeded fill per source asset. A second press or a race hits P2002 and gets the existing job. A failed fill drops out of the index, so **Try again** can queue a new one.
- **Fill runs when asked, with a pill** *(user's choice)*. Picking 16:9 never spends anything by itself.
- **Download names: chat title + label** *(user's choice)*. `<title slug>-ad-<n>[-v<k>]-<1x1|4x5|16x9>.jpg`; `-v<k>` only when the ad has more than one version, matching "Ad 2 · V3". The slug is lowercase `a-z0-9` and hyphens, at most 50 characters at a word boundary, falling back to `admuse`.
- **Downloads go through a route that names the file** (default). `GET /api/ads/<adId>/download?format=4x5` checks the user, loads the chat's ads, computes the label, signs the `fl_attachment:<name>` URL and answers 302. Why: the label depends on the whole chat, and the status poll returns one message's ads, so it can't name them. Signing at click time also means a page render signs 3 URLs per ad instead of 6. Rejected: naming in `getChat` and the poll (the poll would have to load every ad in the chat every 2 s).
- **One labelling function for the studio and the server** (default). The "Ad 2 · V3" logic moves out of `chat-studio.tsx` into a pure `lib/data/labels.ts` (no imports, unit-tested), used by the studio and the download route. One source of truth, so a file name always matches the screen.
- **Only message jobs are ads** (default, a fix this plan needs). `findVersion` (`lib/data/edits.ts`) also requires the asset's job to have a message, so a fill's id can't be passed to Edit, Select, Headline or Extend as if it were an ad.

## Context

- **Read:** `AGENTS.md`; `docs/data-model.md` (§3 Asset, Generation and its partial unique index; §4 "16:9 fill or HD upscale" and "Free actions"); `prisma/schema.prisma`; `prompts/02-studio.md`, `prompts/09-edit-versions.md`; `lib/cloudinary/{urls,effects,client}.ts`; `lib/data/{images,chats,edits,types}.ts`; `lib/actions/{edit,ad-direction}.ts`; `lib/jobs/{run,transitions}.ts`; `app/(app)/(studio)/actions.ts`; `app/api/messages/[messageId]/ads/route.ts`; `components/studio/{chat-studio,preview-panel,use-ad-updates}.tsx`; `app/globals.css` (tokens).
- **Skills:** `cloudinary-transformations` 1.1.0 and `cloudinary-docs` 1.2.0 (both current). At build: `cloudinary-upload`, `prisma-client-api`.
- **Docs read:**
  - [Text layer options](https://cloudinary.com/documentation/image_text_layers): styling parameters, `co_` colour, special characters, double-encoding `,` `/` `%`, no emoji.
  - [Custom and special fonts](https://cloudinary.com/documentation/image_text_layer_fonts): `Name@google_<size>_<weight>`, numeric weights, case-sensitive names.
  - [Advanced text layer options](https://cloudinary.com/documentation/image_text_layer_advanced_options): wrapping needs `c_fit` with a pixel width; `fl_text_disallow_overflow`.
  - [Generative fill](https://cloudinary.com/documentation/generative_fill): `b_gen_fill` with a pad mode; same inputs give the same result; 423 while generating; not for fetched images.
  - [Placing layers on images](https://cloudinary.com/documentation/layers): `l_` … `fl_layer_apply`, gravity and offsets.
- **Builds on:** plan 02 (renditions as opaque URLs), plan 08 (`headlineSpace`, versioned requests), plan 09 (effect engine, versions, `findVersion`).

## Design

- **Principle:** *derive cheap, store expensive* (invariant 7). The headline and the crops are derived on every request from a few stored facts (a short string, a direction key), so they're free to change. The fill is expensive, so it's made once, stored as its own asset, and everything wide is derived from that copy. The second idea: *let the database enforce "once"*. A partial unique index, not a read-then-write in code, decides that a version gets one fill.
- **Data:** no schema change, no migration.
  - `Asset.headline` (exists) is set or cleared in place on the version's result Asset.
  - A fill is a `Generation` with `action = fill`, `messageId` null (CHECK `(action IN ('fill','upscale')) = (messageId IS NULL)`), `sourceAssetId` = the version, `cost` 0, `prompt` = the saved fill transformation, `direction` null, `idempotencyKey` = the browser's uuid for that press. Its result is an `Asset` with `kind = result`, `parentId` = the version.
  - `docs/data-model.md` gets one line on `Generation.prompt` for fill.
- **Types** (`lib/data/types.ts`):
  ```ts
  type Ad = { …; headline: string | null; fill: AdStatus | null; formats: Record<AdFormat, Rendition | null> | null };
  // formats["16:9"] is null until the version's fill has succeeded.
  // Rendition.downloadUrl becomes "/api/ads/<adId>/download?format=4x5" (our route).
  ```
- **URLs** (`lib/cloudinary/urls.ts`, signed, `authenticated`), for a 1080×1350 4:5 with a `top` headline:
  ```
  c_fill,g_auto,w_1080,h_1350
  /co_rgb:0b0f1a,b_rgb:faf6ed,c_fit,w_907,l_text:Chakra%20Petch@google_70_700_center:Cold%20brew%252C%20reimagined
  /bo_<pad>px_solid_rgb:faf6ed/bo_3px_solid_rgb:0b0f1a      ← padding, then the thin ink border
  /fl_layer_apply,g_north,y_81
  /f_auto/q_auto                                             ← display; download: q_auto + fl_attachment:<name>, .jpg
  ```
  The exact label chain (padding by a same-colour border, rounded corners or not) is settled by step 1's probe, which renders it for real. 16:9 uses the fill's public id instead of the version's.
- **Flow: headline**
  1. Browser: `setHeadline({ chatId, adId, headline })` (server action).
  2. `requireUserId()` → zod (uuids; `Headline` rules; empty → null) → `saveHeadline(userId, …)` (`lib/data/edits.ts`): **[transaction: one statement]** `asset.updateMany({ where: { generationId: adId, chatId, userId, kind: 'result', generation: { messageId: { not: null } } }, data: { headline } })`. 0 rows → "That ad isn't available."; a `sample/` id → refused.
  3. `refresh()`; the page re-renders with new signed URLs. No network call to Cloudinary: the first view of a new URL renders it (about 1 transformation).
- **Flow: 16:9 fill**
  1. Browser: `extendAd({ chatId, adId, idempotencyKey })`, a new key per press, kept until the server answers (as plan 09).
  2. `requireUserId()` → zod → `queueFill(userId, …)` (`lib/data/renditions.ts`): **[transaction]** refuse a tombstoned user → `findVersion` (message jobs only; not a sample) → this month's `UsageMonth` row → create the queued fill Generation. On P2002 (the press key, or `Generation_one_rendition_key`): roll back, return the source's existing queued/running/succeeded fill, looked up by `userId` and `sourceAssetId`.
  3. `after(() => runJobs(userId, [jobId]))` if the job is queued. Answer `{ ok: true }`.
  4. Runner (`lib/jobs/run.ts`): `claim` **[transaction]** → `engineFor('fill')` = effect → `effectUrl(source, savedFill)` → HEAD every 2 s **[network call]** (423 waits, 200 ready, 4xx fails with `X-Cld-Error`) → `storeEffect` to `generations/<id>` **[network call]** → `finalizeResult` **[network call]** → `complete` **[transaction]**. The 90 s deadline from `startedAt`, as every job.
  5. `complete` writes the child Asset and skips the auto-select for a job without a message (a fill is a rendition, not a new ad).
  6. The studio polls the version's message (`GET /api/messages/<id>/ads`, existing) while any ad there has `fill` queued or running. `getMessageAds` now includes each ad's latest fill status and, once it succeeds, a 16:9 rendition.
- **Flow: download**
  1. The Download link is `/api/ads/<adId>/download?format=4x5` (`target="_blank"`, as now).
  2. Route handler: `requireUserId()` → zod (`adId` uuid, `format` in `1x1|4x5|16x9`) → `getDownload(userId, adId, format)` (`lib/data/downloads.ts`): one query for the ad's chat by `userId` (title, and every message job's id, source and status, in chat order) → `labels.ts` → file name → `signedRenditionUrl(…, { download: name })`. Not found, not yours, not finished, or 16:9 without a fill → 404.
  3. **302** to the signed Cloudinary URL, `Cache-Control: private, no-store`. Cloudinary answers with `Content-Disposition: attachment; filename="<name>.jpg"`.
- **Invariants:**
  1. *Ownership:* the three new entry points (`setHeadline`, `extendAd`, the download route) start with `requireUserId()` and filter by `userId`. Someone else's ad gets the same "not available" / 404 as a missing one.
  2. *Credits in a transaction:* the fill costs 0 and is queued in a transaction with its `UsageMonth` row, so lesson 10 only adds the conditional charge there.
  3. *Idempotency:* the fill's `idempotencyKey` plus the one-rendition index. A repeat or a race charges nothing and returns the existing job.
  4. *Forward only:* the fill moves through `transitions.ts` like every job.
  5. *No transaction across a network call:* `queueFill` and `saveHeadline` make no network call; the runner keeps transaction → network → transaction.
  6. *Immutable pixels:* the headline is a URL, never pixels; the only in-place change is `Asset.headline`, which the invariant allows. The fill is a new Asset.
  7. *Derive cheap, store expensive:* **this plan's core** (above). No delivery URL ever chains `b_gen_fill`.
  8. *Deterministic public ids:* the fill lives at `generations/<generationId>`.
  9. *Validate at every boundary:* action inputs and the route's params (zod), the headline's characters, the poll's answer in the browser (its schema gains `headline` and `fill`), the effect check and upload answers (existing).
  10. *Timeouts:* the effect engine's 10 s checks, 30 s upload and 90 s deadline. The fill URL is deterministic, so asking again reads the same derivation and never bills twice.
- **Failure modes:**
  - Headline save fails: the action returns an error, the old URLs stay; nothing to clean up.
  - A headline with a character Cloudinary can't render: refused by zod before saving. If one slips through, the image fails to load; the preview's image error state shows, and step 1's probe is meant to make that impossible.
  - `queueFill` fails: the transaction rolls back; the press key stays in the browser, so pressing again is the same press.
  - The server dies after `queueFill` commits, before `after()` runs: the job stays queued. Pressing Extend again hits P2002 and re-kicks the queued job (as plan 09). Lesson 12's sweeper also catches it.
  - Cloudinary refuses the fill (4xx): the job fails with the reason and refunds (0 today); the preview says "The 16:9 fill failed · you weren't charged." with **Try again** (a new key).
  - The server dies mid-fill: the row stays `running` for the sweeper; a retry reuses the same derivation, so nothing is billed twice.
  - The fill is stored but `complete` loses the race: `complete` changes 0 rows; the file at `generations/<id>` is found by the next look.
  - Download of a format that isn't ready: 404, and the UI never shows that link.
- **Trade-offs:**
  - **Headline as an overlay** vs. a stored image: free and editable forever; costs one small derivation per new headline per format (about 1 transformation each), cached by Cloudinary after that.
  - **Fill once per version** vs. once per original ad: an edited version has different pixels, so it needs its own fill. Each version is extended only if someone asks for its 16:9.
  - **Download through a redirect route** vs. links signed in the page: one extra request per download, in exchange for names that always match the screen and a page that signs half as many URLs.

## Design (screens)

No new design image: this extends plan 02's preview and plan 09's composer with the same components.

- **Preview actions** (`preview-panel.tsx`), in order: Edit (Pencil), **Headline** (`Type`), Resize (Crop), Download (yellow, Download). All `Button size="sm"`. Headline toggles the composer mode, like Edit.
- **Composer row** (`chat-studio.tsx`): Generate (yellow), Edit, Background, Remove, **Headline**, Resize, New chat. It already wraps on phones.
- **Headline mode:** field icon `Type`; placeholder "Write a headline for Ad 2 · V3…"; the field is prefilled with the current headline; button "Save headline" (or "Remove headline" when the field is empty and the ad has one). Over 80 characters: "Keep it to 80 characters or fewer." A refused character: "Headlines can use letters, numbers and simple punctuation." The cost line reads "Headlines are free."
- **16:9 states in the preview frame** (the frame takes the 16:9 shape in each):
  - No fill: the `rounded-tile bg-sand` box (as the empty state) with "16:9 extends the picture with AI · uses 1 generation." and an **Extend to 16:9** pill (`Button size="sm" variant="action"`, `Sparkles`: it's the main action while Download is disabled).
  - Queued or running: the Generating look from `AdTile` (mint-soft, teal glow, `motion-safe:animate-pulse`) with "Extending to 16:9 · about 20 s".
  - Failed: "The 16:9 fill failed · you weren't charged." and **Try again**.
  - Succeeded: the wide image.
  - Download is disabled in every state but the last.
- **Phones (390 px):** no layout change; the extra pill wraps in both rows. The headline on the image scales with the image.
- **New tokens:** none. The overlay colours are the `ink` and `cream` token values, written once in `lib/cloudinary/urls.ts` with a comment naming the tokens (a URL can't read CSS variables).

## Cost

- Headline: 0 generations. Cloudinary: about 1 transformation per new headline per format viewed or downloaded.
- 1:1, 4:5, downloads: 0 generations; ordinary transformations.
- 16:9 fill: 1 generation per version (charged from lesson 10; 0 now). Cloudinary: `b_gen_fill` is about 50 transformations ≈ 0.05 credits, once per version.
- **This plan's real budget:** 2 fills (about 0.1 Cloudinary credits): one through `check:provider -- --fill`, one through the UI. The probe and headline checks are ordinary transformations (a few dozen, a fraction of a credit). No Image Generation calls.

## Steps

- [x] 1. **Probe headlines** (free): `scripts/probe-headline.ts` (`npm run probe:headline`) signs headline URLs on one stored result for: plain words, `,` `/` `%` `?` `'` `’` `&` `é` `ü` `ß`, 80 characters, and an emoji. It HEADs each and prints status and `X-Cld-Error`. It settles SDK `overlay` vs `raw_transformation` signing and the label chain. (check: every allowed string 200 with an image; the emoji is the only refusal; view 2 rendered samples.)
- [x] 2. **Labels in one place:** `lib/data/labels.ts` (pure) + `labels.test.mjs`; `chat-studio.tsx` uses it. (check: `npm test`; the studio's labels unchanged on a chat with edits.)
- [x] 3. **Headline rules:** `Headline` schema in `lib/validation.ts` + tests. (check: `npm test`.)
- [x] 4. **Renditions:** `urls.ts` (headline overlay; crop of the fill for 16:9; download variant), `images.ts`, `types.ts`, `chats.ts` selects (`headline`, the version's direction, latest fill and its result). (check: `npm run typecheck`; a signed 4:5 and 1:1 URL with a headline answers 200 by `curl -I`.)
- [x] 5. **Headline action and mode:** `saveHeadline`, `setHeadline`, the composer mode and the preview pill; tighten `findVersion`. (check: save, change and clear a headline in the UI; the `Asset.headline` row in Prisma Studio; a fill id as `adId` is refused.)
- [x] 6. **Fill job:** `fillRequest` (`fill-v1`) in `ad-direction.ts` + test; `effects.ts` accepts it; `engineFor`; `complete` skips auto-select without a message; `queueFill`; `extendAd`; poll includes `fill`. (check: `npm run check:db` gains a race case: two `queueFill` at once on one version → one Generation; `npm run check:provider -- --fill` runs one real fill → succeeded, child Asset, `generations/<id>` is `authenticated`.)
- [x] 7. **16:9 states in the preview** and the poll schema. (check: pick 16:9 → pill; Extend → Generating → wide image; reload → still there, no new job; press again → no second row.)
- [x] 8. **Download route and names:** `lib/data/downloads.ts`, `app/api/ads/[adId]/download/route.ts`, `Rendition.downloadUrl`. (check: `npm run check:auth`; signed-in download of each format saves `<title>-ad-n[-vk]-<fmt>.jpg` with the headline; someone else's ad → 404.)
- [x] 9. **Screens:** Playwright at 1440 and 390 px (emulated, `scrollWidth` = width): preview with a headline (top and left directions), the three 16:9 states, headline mode. Compare, fix, repeat.
- [x] 10. **Checks:** `npm run lint`, `typecheck`, `test`, `build`, `check:auth`, `check:db`; `npx prisma migrate status` clean.

## Files

- Create: `lib/data/labels.ts`, `lib/data/labels.test.mjs`, `lib/data/renditions.ts`, `lib/data/downloads.ts`, `app/api/ads/[adId]/download/route.ts`, `scripts/probe-headline.ts`.
- Change: `lib/cloudinary/urls.ts`, `lib/cloudinary/effects.ts`, `lib/data/{images,chats,edits,types}.ts`, `lib/actions/ad-direction.ts` (+ test), `lib/actions/edit.ts` (`FILL_COST`), `lib/jobs/{run,transitions}.ts`, `lib/validation.ts` (+ test), `app/(app)/(studio)/actions.ts`, `components/studio/{chat-studio,preview-panel,use-ad-updates,status-line}.tsx`, `scripts/check-db.ts`, `scripts/check-provider.ts`, `package.json` (scripts `probe:headline`; `test` gains `labels.test.mjs`), `docs/data-model.md` (one line), `prompts/README.md`.

## Acceptance criteria

- WHEN the user saves a headline on a version THE APP SHALL show it on the preview in every format, and store only `Asset.headline` (no new Asset, no new Cloudinary file).
- WHEN the user saves an empty headline THE APP SHALL remove it from every format.
- WHEN a headline has more than 80 characters or an emoji THE APP SHALL refuse it with a message and save nothing.
- WHEN the user picks 4:5 or 1:1 THE APP SHALL show a `c_fill,g_auto` crop with the headline drawn after the crop.
- WHEN the user picks 16:9 on a version without a fill THE APP SHALL start nothing and offer "Extend to 16:9".
- WHEN the user presses Extend to 16:9 twice, or two requests race, THE APP SHALL create exactly one fill job for that version.
- WHEN a fill succeeds THE APP SHALL store it as a child Asset of the version at `generations/<id>`, not select it, not list it as an ad or version, and serve every later 16:9 view and download from it without a new job.
- WHEN a fill fails THE APP SHALL say so, refund its cost, and allow Try again.
- WHEN the user downloads THE APP SHALL save the format on screen, with its headline, as `<title>-ad-<n>[-v<k>]-<format>.jpg`.
- WHEN anyone asks for a headline, fill or download of an ad that isn't theirs THE APP SHALL answer exactly as for a missing one.

## Verification

- `npm run probe:headline`: the table of strings and statuses; two rendered samples viewed.
- `npm test`: labels, headline rules, `fill-v1`.
- `npm run check:db`: the fill race case → one row; a fill id refused by `findVersion`.
- `npm run check:provider -- --fill`: one real fill, its log (seconds to ready, stored, succeeded), the child Asset in Prisma Studio, the `authenticated` asset at `generations/<id>` in Cloudinary.
- **The principle, proven:** after the fill, view 16:9, change the headline twice and download 16:9; the `Generation` table still has one fill row for that version, and every 16:9 URL's public id is the fill's.
- `curl -sI` on a signed download URL: `content-disposition: attachment; filename="…-ad-1-4x5.jpg"`.
- Signed in as the seed user: `/api/ads/<another user's ad>/download?format=4x5` → 404, same body as a random uuid.
- Screens at 1440 and 390 px, as step 9.
- `npm run lint`, `typecheck`, `build`, `check:auth`; `npx prisma migrate status`.

## Risks and open questions

- **Signing text layers.** Plan 09 found Cloudinary checks signatures on decoded text, and the SDK mis-signs some encodings. Double-encoded `%252C` may sign differently again. Step 1 settles it before anything depends on it; if a character can't be signed reliably, it leaves the allowed set and the plan says so.
- **Chakra Petch through `@google`.** Not in Cloudinary's built-in list, so it relies on the Google syntax and numeric weight 700. If it fails, fall back to a built-in bold sans and note it.
- **Label chain.** Padding by a same-colour border and a second border for the ink line are standard layer transformations, but rounded corners on a bordered text layer are untested; the probe decides.
- **Fill on non-3:4 sources.** Every result so far is 3:4 at 2K. A wider source gets less fill; `c_pad` handles any shape.
- **Live updates vs. refresh.** `useAdUpdates` keeps polled answers per message. After a headline save, the refreshed server data must win over an older polled answer; step 5 checks it.
- **Gen fill and `authenticated` sources.** Plan 09 proved effects on signed `authenticated` URLs; `b_gen_fill` is the same kind of derivation, proven in step 6.

## Result

Shipped on 2026-11-30 as planned, with the differences below. A user can write a headline on any version (drawn by Cloudinary as a signed text layer, ink on a cream label, in the top band or left column its direction kept clear). 1:1 and 4:5 are `c_fill,g_auto` crops with the headline drawn after the crop. 16:9 is offered as **Extend to 16:9**, runs one `b_gen_fill` job per version, and every later 16:9 view, headline change and download is a crop of that stored fill. Downloads go through `GET /api/ads/<id>/download` and arrive as `<chat title>-ad-<n>[-v<k>]-<format>.jpg`.

**Evidence**

- `npm run probe:headline`: 12 headlines (`,` `/` `%` `?` `'` `’` `&` `–` `é` `ß` `$` `€` `£` `#` `+` `"` `“”` `!`, Thai, Vietnamese, 80 characters) render 200; the SDK's two signing paths get **401** for every one; an emoji gets 400. The app's own `signedRenditionUrl`: 1:1, 4:5 and 16:9 × top and left all 200; the download serves `attachment; filename="cold-brew-ad-2-v3-4x5.jpg"`.
- `npm test`: 36/36 (labels, headline rules, `fill-v1`).
- `npm run check:db`: all pass, including the plan 10 section: two Extend presses at once make **one** fill row; the same press again and a press after it finished both get that row; the fill is a child Asset, never selected, never an ad; a fill's id is refused by Edit, Headline, Extend and Select; another user can't extend or download; a failed fill can be tried again; downloads are named `…-ad-1-v1-4x5` / `…-ad-1-v2-1x1` like the studio.
- `npm run check:provider -- --fill`: one real fill, 423 → 200 in 12 s, stored as a private 1920×1080 `png` at `generations/<id>`, child of the ad; its 16:9 rendition with a headline loads; extending again reuses it.
- Browser (`next build && next start`, headless Chrome, signed in as the seed account): headline saved on a `left` ad and a `top` ad; 1:1, 4:5 and 16:9 render with it; 16:9 went "16:9 extends the picture with AI · uses 1 generation." → Waiting → "Extending to 16:9 · about 20 s" → the wide ad in 18 s. **The principle:** after that, two headline changes, 16:9 views and a 16:9 download left exactly one fill row for the version (cost 0, no message), and the download URL is a crop of `generations/<fill id>`. The route answers 302 `private, no-store`; Cloudinary answers `attachment; filename="saassy-classic-ads-with-woobly-typography-ad-1-16x9.jpg"`. A random uuid, a malformed id, a fill's id and a bad format all get the same 404 body. 1440 and 390 px screenshots; `scrollWidth` 390.
- `lint`, `typecheck`, `build`, `check:auth` (6 actions, 2 route handlers), `prisma migrate status` clean.

**Differences from the plan**

- **Headline characters: Latin (Vietnamese included) and Thai, not "any language".** Cyrillic and Japanese render with status 200 but as empty boxes: Chakra Petch has no glyphs for them. A 200 isn't proof; looking at the pixels was.
- **Renditions are signed by our own 10-line signer** (`signTransformation` in `urls.ts`) over the decoded transformation, because the SDK signs the encoded form and Cloudinary refuses it for every text layer. Photos and effect URLs keep the SDK (they have no encoded text).
- **The label** is a cream padding border plus a 3 px ink border, square corners (the probe's chain). 16:9 with a top headline wraps at 60 % of the width, not 84 %, so the label isn't a full-width bar.
- **`FILL_COST` and the engine** live in a new `lib/actions/fill.ts`, not `edit.ts`: the fill isn't an edit pill.
- **Live updates:** instead of "refreshed data wins once nothing is in flight", polled answers now belong to the server render they were asked against. A new render (after saving a headline or pressing Extend) discards older answers, so the Extend pill can't flash back for a tick.
- **"Another user's download is 404"** is proven with the real `getDownload` in `check:db`. No other dev account has a finished ad to try in the browser.
- **Known difference from a single action row:** at 1440 px the preview's four buttons don't fit in its 30rem column, so Download wraps to a second centred row (as on phones).

**Spent:** 2 real `b_gen_fill` (about 50 transformations each, ≈ 0.1 Cloudinary credits in all) and a few dozen ordinary transformations for the probe and headlines. 0 Image Generation runs, 0 app generations.

**One prompt that would have done this in one pass:** "Draw headlines as a Cloudinary text layer in Chakra Petch through `@google`, signed over the decoded transformation with our own signer (the SDK's signature is refused), with `,` `/` `%` double-encoded; allow only the scripts the font draws and look at rendered pixels to decide. Keep 1:1/4:5 as `c_fill,g_auto` with the headline after the crop. Make 16:9 a `b_gen_fill` job on the effect engine, once per version by the existing partial unique index, stored as a child Asset that is never an ad, and crop every 16:9 from it. Name downloads in a redirecting route with one shared labelling function."

## What we learned

Cheap and expensive work want opposite designs. The headline and the crops are derived on every request from a short string, so they can change freely and cost almost nothing. The fill is expensive, so it is made once, stored, and everything wide is derived from that copy. "Once" is a database fact, not an `if` in code: a partial unique index turned two simultaneous presses into one job without a lock. And a 200 is not proof that an image is right: a signature, a font and a glyph can each fail while the status code says everything is fine.
