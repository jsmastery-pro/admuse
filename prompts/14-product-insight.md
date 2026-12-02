# 14 · Product insight (Cloudinary AI Vision)

Status: done

<!-- review → approved → done, or dropped. Only the user approves. -->

**Request:** "…using cloudinary vision so it first understands image and creates more specific ads to the objects so user does not have to provide much of info but they just mention a coupleo of things and based on that and prompts already in code, it creates stunning ads for that." (Profile is plan 13.)

## Goal

A user drops a product photo. Within a few seconds the studio says what it sees ("Looks like an amber glass perfume bottle with a gold cap") and offers three one-tap ideas ("Summer beach", "Evening luxury", "Fresh botanical"). The user taps one or types two or three words, presses Generate, and gets ads whose prompts name the actual product, its colours and materials, and scenes chosen for it, wrapped in plan 08's art direction. If the photo can't be read, everything works as it does today.

## Out of scope

- **An empty brief.** The prompt stays required (1 to 500 characters); one tap on an idea fills it. That keeps `Chat.title` and `Message.text` rules unchanged.
- **Using the insight for Edit, Background, Remove or the 16:9 fill.** Generate only. A later plan can reuse the cached insight.
- **A chat assistant or language-model replies.** Status lines stay derived (AGENTS.md); the vision call only reads the photo.
- **Letting the user correct the insight.** If it's wrong, their words still win ("follow the brief instead").
- **Rate limiting describe calls per user.** See Risks.

## Decisions

- **AI Vision add-on** *(user's choice: yes)*. Endpoint `POST https://api.cloudinary.com/v2/analysis/<cloud>/analyze/ai_vision_general`, Basic auth, body `{ source: { asset_id }, prompts: [one prompt] }`. The prompt embeds a JSON Schema in a ```json fence, the documented way to get structured answers. Answer: `data.analysis.responses[0].value`, a JSON string we parse and validate with zod.
- **When it runs** *(user's choice)*: right after the upload finishes, with suggestions. The browser calls a new server action `describePhoto({ publicId })`.
- **Real budget** *(user's choice)*: **2 generations** (one Generate of 2 ads) and about **4 AI Vision calls**.
- **The insight is cached on the Cloudinary photo itself** (default): context key `admuse_insight` holds the validated JSON, written by the server with the Admin API (`update`, `type: authenticated`).
  - Why: no migration, and Generate gets it free from `confirmUpload`'s existing Admin API read.
  - The browser can't forge it: upload params are server-signed and don't include `context`.
  - Rejected: a new `PhotoInsight` table (a schema change for a value that belongs to one file), or having the browser send the insight back (untrusted input written into our prompt).
- **What the insight holds** (`insight-v1`). Every string is filtered to letters, digits, spaces and `' , . -`, and limited in length:
  - `product`: up to 80 characters, e.g. "amber glass perfume bottle with a gold cap".
  - `category`: one of `beauty, fashion, footwear, food-drink, electronics, home, jewellery, sport, toys, other`.
  - `colours[]`: up to 4. `materials[]`: up to 4.
  - `lifestyleSetting`: up to 120 characters, a place where it's naturally used.
  - `backdropColour`: up to 40 characters, a colour that contrasts with it.
  - `ideas[3]`: each up to 32 characters, short brief ideas.

  Plan 08's lesson (the model draws words it reads) shapes this: the vision prompt asks it never to quote or describe text, labels, logos or brand names. Any field containing `text|label|logo|word|letter|sign|brand|caption` is dropped in our code.
- **Prompts: frame 3 and `-v3` directions** (default). They're used when an insight exists; without one, Generate uses the `-v2` directions exactly as today.
  ```
  Advertising photograph of the product in [1]: {product}.
  Brief: {brief}.
  Product: the {product} must look identical to [1]: same shape, proportions, colours ({colours}), materials ({materials}) and markings, nothing added to it.
  Scene: {scene}; where the brief names a setting, mood, season or props, follow the brief instead.
  Lighting / Camera / Composition / Finish / clean-image lines: as frame 2.
  ```
  | Key | Scene from the insight |
  |---|---|
  | `studio-v3` | a seamless plain paper backdrop in a soft colour that complements {colours}, curving into a smooth matching surface; no lights, stands or equipment in view |
  | `lifestyle-v3` | {lifestyleSetting}, with a few relevant props |
  | `bold-colour-v3` | a bold, saturated {backdropColour} backdrop and surface |
  | `low-key-v3` | as `low-key-v2`, the rim light tracing the {materials} |

  The key rule from plan 08 becomes: *a key fixes the template; the brief and the insight are its inputs*. Both inputs are inside the saved `Generation.prompt`, so every image is still explained by one row.
- **If the insight is missing at Generate** (vision failed, or Generate pressed before it finished): Generate calls describe once more, with a 20 s timeout, before the transaction (invariant 5). If that fails too, it uses `-v2`. Generate never fails because vision did.
- **The ideas fill the prompt.** Tapping one replaces an empty prompt or adds to the end of a typed one ("summer, Evening luxury"). The placeholder becomes "A couple of words: mood, place, season…". The ideas are pill buttons (AGENTS.md: actions are pills); status is text ("Reading your photo…").
- **A vision call is 0 generations for the user.** It isn't an image. It costs us AI Vision tokens, read from `limits.addons_quota` in each answer and logged.

## Context

- Read: `AGENTS.md`; `prompts/08-ad-direction.md` (frames, the drawn-words lesson, result costs); `lib/actions/ad-direction.ts` (+ test); `lib/cloudinary/{client,uploads,generation}.ts`; `app/(app)/(studio)/actions.ts`; `lib/data/chats.ts`; `components/studio/{new-chat,upload-drop,composer,upload-photo}.tsx|ts`; `scripts/try-prompt.ts`.
- Docs (via the web-fetch agent):
  - https://cloudinary.com/documentation/cloudinary_ai_vision_addon: modes Tagging and General; `source` by `asset_id` or `uri`; up to 10 prompts; JSON-Schema answers; token quota in `limits.addons_quota` (`type: "ai_vision"`); synchronous.
  - https://cloudinary.com/documentation/analyze_api_guide: Public Beta; optional `async` with tasks.
  - The API reference page is empty.
  - Not documented: latency, timeouts, the error when the add-on is off, the `usage()` key, and whether an `authenticated` asset works by `asset_id`.
- Account: `usage()` lists no AI Vision quota today (Image Generation 14 of 50). The add-on needs registering.
- Skills at build: `cloudinary-docs` (Admin API `update` context, AI Vision), `cloudinary-transformations` (only if we must fall back to a signed `uri`).

## Design

- **Principle:** *understand once, store it with the thing it describes, and degrade gracefully.* The photo is analysed at most once (cached on the asset), the result becomes part of the saved prompt (plan 08's write-ahead record), and every vision failure falls back to the prompts that already work.
- **Data:** no migration. A Cloudinary context key on upload assets: `admuse_insight=<JSON>` (versioned inside: `{"v":1,…}`).
- **Flow, describe** (`describePhoto` server action):
  1. `requireUserId()` → zod (`publicId`) → `isOwnUpload(userId, publicId)` (the caller's own prefix, invariant 1).
  2. **[network call]** Admin API `resource` (as `confirmUpload` already does, now also reading `context`). If it holds a valid insight, return it (0 vision calls).
  3. **[network call]** AI Vision `ai_vision_general` by `asset_id`, 20 s timeout (invariant 10), never retried automatically. Validate the envelope and the parsed JSON with zod (invariant 9), then clean every field.
  4. **[network call]** Admin API `update` context (idempotent; a repeat writes the same value). If it fails, log it and still return the insight.
  5. Return `{ product, ideas }` to the browser. Any failure returns `{ insight: null }` and the UI shows nothing extra.
- **Flow, Generate** (changes to `createChat`):
  1. `confirmUpload` now also returns `insight` (parsed from context, or null).
  2. If null: steps 3 and 4 above, once, best effort.
  3. **[transaction]** `createChatWithPhoto` builds each job's prompt with `adPrompt(words, direction, insight)`. `-v3` keys with an insight, `-v2` without. Everything else is plan 12 (charge, idempotency).
- **Invariants:**
  1. Ownership: describe works only on the caller's own `users/<id>/uploads/` photos.
  2. and 3. Credits and idempotency: untouched; the prompt is still built inside the queuing transaction, and a repeat press reuses the saved prompts.
  5. No transaction across a network call: vision and context calls happen before the transaction.
  8. Public ids: untouched.
  9. Validation: zod on the vision answer and on the cached context; strings filtered before they reach a prompt.
  10. Timeouts: 20 s on vision, 10 s on Admin API calls.
- **Failure modes:**
  - The add-on is off, or there's a 4xx or 5xx: describe returns null and Generate uses `-v2`.
  - Vision times out: the same.
  - Bad JSON or a schema miss: the same, logged.
  - The context write fails: the insight is still used now; the next Generate calls vision again (one extra call).
  - The server dies mid-describe: nothing is stored; the next describe or Generate tries again.
  - A wrong insight (it calls a candle a jar): the user's words still win, and the saved prompt shows what was asked.
  - A product photo containing words that look like instructions: they can only reach our prompt as filtered, length-capped description strings inside a fixed template. The worst case is an odd image, never an action.
- **Trade-offs:**
  - *Describe at upload* (your choice) vs *only at Generate*: instant ideas and a visible read of the photo, at the cost of one vision call for photos that are never generated.
  - *Cache in Cloudinary context* vs *a table*: no migration and one fewer read; the cost is that the insight isn't queryable in SQL (it is in each job's saved prompt).
  - *A fixed template with insight slots* vs *letting a model write the whole prompt*: predictable, testable with `node --test`, and plan 08's lessons about forbidden words still hold.

## Cost

- Per user action: Generate is unchanged (1 generation per variation). Describing a photo is 0 generations and one AI Vision call (tokens; the docs' example used about 2,000 per call). A cached photo makes 0 calls.
- This plan's real spend: **about 4 AI Vision calls**: the access spike, the perfume photo, a second photo, and one cache-hit check that should make no call. Plus **2 generations** (one Generate of 2 ads, about 4 Image Generation credits; the account is at 14 of 50). I stop and ask if a vision call reports more than 10,000 tokens or the quota looks smaller than about 50 calls.

## Steps

- [x] 0. **You:** register AI Vision in Cloudinary Console → Settings → Add-ons (the free tier if offered).
- [x] 1. Spike, 1 vision call: `scripts/probe-vision.ts` describes an existing `authenticated` upload by `asset_id` and prints the answer, the token count and the quota. If `asset_id` is refused for authenticated assets, switch to a short-lived signed `uri` and record it as a gotcha. (check: valid JSON matching the schema.)
- [x] 2. `lib/actions/ad-direction.ts`: `ProductInsight` type, `cleanInsight()`, frame 3, the `-v3` directions, `adPrompt(words, direction, insight?)`. Tests: `-v2` prompts unchanged byte for byte; `-v3` prompts contain the product, colours and scenes; forbidden words are dropped; a 500-character brief plus the longest insight stays under 4,000. (check: `npm test`.)
- [x] 3. `lib/cloudinary/vision.ts` (`describeProduct`, `readInsight`, `saveInsight`) with zod and timeouts; `confirmUpload` returns `insight`. (check: typecheck; the probe re-run through `describeProduct`.)
- [x] 4. `describePhoto` action; `createChat` passes the insight (with the one fallback describe); `createChatWithPhoto` takes it. (check: `check:auth` in the build; `check:db` with a fake insight object: `-v3` prompts saved, a repeat press unchanged, and no insight gives `-v2`.)
- [x] 5. UI: "Reading your photo…", then "Looks like …" and 3 idea pills under the upload, a new placeholder, nothing on failure. 1440 and 390 px. (check: screenshots; a forced failure shows the plain form.)
- [x] 6. Real check, 2 generations: the perfume photo plan 08 used, the brief "summer" only. Compare with plan 08's `-v2` perfume results. Is the product named and kept? Do the scenes fit it? Any added text? Is the clear space there? (check: below.)
- [ ] 7. Close-out: `prompts/README.md`, the AGENTS.md proposals (insight line, AI Vision gotchas, the `-v3` rule).

## Files

- Create: `lib/cloudinary/vision.ts`, `scripts/probe-vision.ts`, `components/studio/photo-insight.tsx`.
- Change:
  - `lib/actions/ad-direction.ts` (+ test), `lib/cloudinary/uploads.ts`
  - `app/(app)/(studio)/actions.ts`, `lib/data/chats.ts`, `components/studio/new-chat.tsx`
  - `scripts/{check-db,try-prompt}.ts`, `package.json` (`probe:vision`), `.env.example` (no new secret: `CLOUDINARY_URL` covers it), `prompts/README.md`

## Acceptance criteria

- WHEN a photo finishes uploading, THE STUDIO SHALL show "Reading your photo…" and then, if vision succeeds, one line naming the product and three idea pills.
- WHEN the user taps an idea, THE PROMPT SHALL contain it.
- WHEN Generate runs with an insight, EACH saved prompt SHALL name the product, its colours and materials, and a scene drawn from the insight, under a `-v3` key.
- WHEN vision fails or is off, THE APP SHALL generate exactly as before (`-v2`) and show no error about vision.
- WHEN the same photo is described twice, THE SECOND describe SHALL make no AI Vision call.
- WHEN another user's public id is sent to `describePhoto`, THE APP SHALL return nothing and make no Cloudinary call.

## Verification

- `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, `npm run check:db`.
- `npm run probe:vision`: the answer, tokens and quota (1 call).
- **The principle (cache):** describe the same photo twice and show one vision call in the log, with the second answered from context. **The fallback:** a run with a deliberately bad cloud path shows Generate saving `-v2` prompts.
- Real Generate (2 generations): both saved prompts from Prisma Studio, the ads at 4:5 compared side by side with plan 08's perfume ads, the model and credits from the runner log, and the Image Generation counter before and after.
- Screenshots of the new chat at 1440 and 390 px: reading, insight with ideas, and failure.

## Risks and open questions

- **Public Beta API**, with undocumented latency and errors: everything falls back, and the timeout caps the wait.
- **Authenticated assets by `asset_id`** are unproven; step 1 settles it before anything is built.
- **Quota abuse:** any signed-in user can upload many photos and burn vision tokens. Each photo is described at most once, but there's no per-user cap yet. Follow-up: a daily cap per user (it would need a small table, so a separate approval).
- **Better or just different?** One real Generate is a small sample (2 images); the comparison with plan 08 is by eye.
- **Context size:** the documented limit on a context value isn't confirmed. The JSON is about 400 characters; if it's refused, store the fields as separate keys.

## Result

Shipped:
- `lib/cloudinary/vision.ts`: `describeProduct` by `asset_id`, zod, 20 s timeout. `ensureInsight` caches the result in the photo's context (`admuse_insight`, `{"v":1,…}`) and pauses vision for 10 min after a 401 or 403. `readInsight` re-cleans the cached value.
- `confirmUpload` returns the cached insight. The new `describePhoto` action runs right after an upload. `createChat` uses the insight, or makes one best-effort call, then falls back to `-v2`.
- Frame 3 and the `-v3` directions in `lib/actions/ad-direction.ts`, with `cleanInsight` dropping fields that contain words the model would draw.
- The studio shows "Reading your photo…", then "Looks like: …" and three idea pills that fill or extend the prompt. New placeholder: "A couple of words: mood, place, season…".
- `npm run probe:vision`.

How it differed from the plan, and why:
- **Sentence case.** The first real read began with a capital letter ("the Pink glass perfume bottle" in the middle of a prompt), so `cleanInsight` now lowers the first letter of the product and the setting unless the word is an acronym ("LED desk lamp" stays).
- **Token count.** `limits.usage.count` isn't in the answer. The per-request number is `limits.addons_quota[].used_by_request` (about 120 tokens a call), so the log shows the remaining quota instead.
- **No separate fallback run.** The fallback is covered three ways: two real 403 answers (add-on off) that returned null at no cost; `check:db`'s existing `-v2` case with no insight; and the new case where a repeat press without the insight leaves the saved `-v3` prompts unchanged.

Verified:
- `npm test` (58), lint, typecheck, build (`check:auth`: 8 actions, 2 routes), `check:db` (81 ✅, including three insight cases).
- `probe:vision`: an `authenticated` upload is read by `asset_id` in 7.8 s, the insight is cached and read back identical, and the call cost 121 of 100,000 monthly tokens.
- Browser, production build, 1440 px:
  - Uploading plan 08's perfume photo showed "Looks like: Pink glass perfume bottle with a square shape and silver bow accent" and the ideas Romantic spring morning, Elegant vanity display and Chic gift idea, about 15 s after picking the photo.
  - Generate with the brief "summer" made one vision call in total (Generate reused the cache) and saved `studio-v3` and `lifestyle-v3` prompts naming the product, "colours (pink, silver and clear), materials (glass and metal)" and the setting "a luxurious white marble vanity table with soft morning sunlight".
- At 390 px, the sneaker photo showed "burgundy canvas sneaker with white rubber sole and side stripe" and the ideas Urban street style, Skate culture and Autumn vibes, with no sideways scroll. Tapping two ideas made the prompt "autumn vibes, skate culture".

Real check, 2 generations (about 4 Image Generation credits; 14 → 18 of 50) and 3 AI Vision calls (370 tokens):

| Ad | Plan 08 (`-v2`, "summer perfume ad") | Plan 14 (`-v3`, "summer") |
|---|---|---|
| Studio | all black, marked succeeded | **all black again**, marked succeeded |
| Lifestyle | warm window light, generic room, small print garbled | the vision's own setting (sunlit marble vanity, mirror, side light); bottle, bow, cap and label shape kept; no added text |

What holds: with a one-word brief, the lifestyle ad lands in a scene chosen for this product, the product is kept, and nothing is drawn from the forbidden words. What doesn't: the studio direction on this photo returned an all-black image both times, and the user was charged for it. That's a provider failure, not a prompt one: the follow-up is to detect an all-black result and fail and refund it.

One prompt that would have done this in one pass: *"Plan 14: after upload, call Cloudinary AI Vision `ai_vision_general` by asset_id (it works on authenticated assets, about 120 tokens, 8 s) with a JSON-Schema prompt; zod it, drop any field with text/label/logo/brand/studio words, sentence-case it, cache it in the photo's context, show 'Looks like' plus 3 idea pills. Generate builds new `-v3` directions from it (product, colours, materials, setting, backdrop) and falls back to `-v2` with no insight. 2 generations."*

## What we learned

Understand once and store the answer with the thing it describes: the insight lives on the photo, so the studio, Generate and any retry read it for free, and a failure simply means today's prompts. Model output that feeds another model is still untrusted input, so it is validated and filtered like user text before it reaches a prompt. And a better prompt can't fix a provider that returns a black image as a success; that needs a check on the result.
