# 16 · Creative ads on GPT Image 2.5

Status: built, untested (the user tests the images)

**Request:**
- "I think this app feels not good because ads are not like empty images, they look like this [reference poster] and even more better"
- "it's about generating actual ads, creative ads, editorial ads … not being fixated to do one thing"
- "how can we ensure Cloudinary AI produces best quality images like i tried on just now and this looks so bad [an Edit 'add descriptive text … make it a poster': garbled text, a studio lamp, the speaker redrawn]"
- "Let's just use gpt-image-2.5 model and make that change happen but don't test anything. I would test everything on my own. Also improve prompt that we're feeding to cloudinary, don't use fixed templates at all but keep it dynamic creative ad creator and tell it to generate it that way. Improve edit feature if needed too. Keep using other LLM AI on hold for now"

## Goal

Generate and Edit produce real, art-directed ads: an invented concept per ad, a designed scene, the exact product, and designed type. All of this comes from the image model itself, briefed as an art director, with no fixed looks in code and no other language model.

## Why the ads looked bad

- **The model:** `auto` + `economy_fast` picked `flux-2-flash`, Cloudinary's cheapest. It writes gibberish, invents props (a studio lamp) and redraws the product.
- **Contradicting prompts:** Edit frame 1 said "Change: add descriptive text" *and* "no writing … added anywhere". The model drew fake text.
- **Edits redrew the product each time:** each Edit started from the previous result only, so the product drifted further every pass.
- **Templates, not ideas:** four fixed looks (studio, lifestyle, bold colour, low-key) can't make creative ads.

## Decisions (the user's)

- **Model pinned to `gpt-image-2.5-flare-edit`** (`model: { id }`), the edit version that the `image_to_image` endpoint takes. Plan 07 saw auto pick this exact id at about 8 credits an image.
  - Cost: about 4x the old model per image. The user's generation cost is unchanged.
  - `seed` is ignored by this model.
  - Docs: https://cloudinary.com/documentation/image_generation_addon (model roster and edit-model table).
- **Generate uses `creative-v1`** (`creativePrompt`). The image model is told to act as a top agency's art director: invent one specific concept for this product and brief, and execute it as a finished print ad.
  - **Must be:** real advertising, never a plain product photo on an empty background; the exact product from [1]; designed type (a 2–5 word headline, an optional supporting line), spelled perfectly.
  - **Must not be:** prices, numbers, specs, certifications, brand names or logos unless in the brief or on the product.
  - **Variety:** each ad gets a different starting angle from `CREATIVE_ANGLES` (12 ways into an idea, e.g. visual metaphor, editorial still life, cinematic story, scale play), shuffled by the press key. The angles are prompts for ideas, not looks; the brief always comes first, and the model invents the concept. A retry of the same press gets the same angles; a new press gets a new mix.
  - **Insight:** plan 14's AI Vision insight still names the product, its colours and its materials, when there is one. Its fixed settings and backdrops are no longer used.
- **Edit uses frame 2:**
  - [1] = the version being edited, [2] = the original product photo, so the product stays the real one across chains of edits.
  - It makes the requested change with the same art direction.
  - It designs words properly when asked ("add a headline", "make it a poster"), and adds none otherwise.
- **Unchanged:** Background (`e_gen_background_replace`), Remove (`e_gen_remove`) and the 16:9 fill are Cloudinary effects, not this model.
- **Job deadline 150 s** (was 90): a slower premium model with two references; a result that lands late is billed by Cloudinary but lost. The status text now says "about a minute".
- **No other language model**, on hold by the user's choice.

## Design

- **Principle:** brief the renderer like a creative team, constrain only what must never vary. The idea and the look are the model's job; the product's identity, legible honest copy and cost rules are ours.
- **Data:** no schema change. New direction key `creative-v1` (it fits `Generation_direction_key`). Older keys and frames stay for saved rows (`headlineSpace` still reads them).
- **Invariants:**
  - 8: same public ids.
  - 9: the prompt is still ours, the user's words are tidied (`cleanBrief` strips `[n]`).
  - 10: the start is never re-sent; the deadline is longer.
  - 3: a retry gets the same angles, so the same saved prompts.
- **Trade-offs:**
  - Type is drawn by the image model now (GPT Image renders text well), so it's no longer guaranteed. The Headline pill's overlay remains for exact words.
  - Rejected keeping the economy model (the quality problem).
  - Rejected a second language model for now (the user's choice).

## Cost

- **Per image:** about 8 Image Generation credits on Cloudinary, instead of about 2.
- **Quota:** this account is on Cloudinary's Free plan, 50 a month, with 28 used before this plan, so roughly 2–3 images are left this month. After that, starts get 429 `MG_00602`; the job fails and is refunded.
- **This plan's own real checks:** none (the user tests).

## Changed

- `lib/actions/ad-direction.ts`: `CREATIVE_KEY`, `CREATIVE_ANGLES`, `creativeAngles`, `creativePrompt`; Edit `EDIT_FRAMES` 1 and 2, `EDIT_FRAME = 2`, `editUsesOriginal`; `headlineSpace("creative-v1")` is `top`.
- `lib/data/chats.ts`: Generate saves `creative-v1` prompts.
- `lib/cloudinary/generation.ts`: `IMAGE_MODEL` pinned, `referenceAssetIds` (1–4).
- `lib/jobs/run.ts`: an Edit sends [source, original photo]; deadline 150 s.
- `components/studio/status-line.ts`, `preview-panel.tsx`: "about a minute".
- Tests: `lib/actions/ad-direction.test.mjs` (creative and edit cases); `scripts/check-db.ts` and `scripts/check-provider.ts` expectations.

## Verification

- Run: lint, typecheck, `npm test` (62), build.
- Not run, by the user's choice: any real generation, `check:db`, browser checks.

## Not done (still open)

- Plan 15 (Generate inside a saved chat, Retry failed) is approved but not built.
- The all-black result check.
- AGENTS.md lines that still describe `economy_fast`, the 90 s deadline, `-v3` directions and "never ask for text".

## Result

## What we learned
