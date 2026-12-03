# 17 · Creative brief v2

Status: built, untested (the user tests the images)

**Request:** "now generated ads are better but we want to make it even more amazing in first place. So improve that creative ad prompt"

## Goal

Generate's first ads look like award-level print campaigns: one clear, surprising idea per ad, crafted art direction, clever designed copy, and the exact product.

## Decisions

- **New version, not an edit:** `creative-v2` (AGENTS.md: a key fixes the template). `creative-v1`'s frame and its 12 starting points stay in `ad-direction.ts` for saved rows; `headlineSpace` treats both as `top`.
- **A creative process, not a list of adjectives:** the model first finds the one product truth for this brief (what it does, how it feels, who it's for), then one simple, unexpected visual idea a reader gets in two seconds, then executes it.
- **Named craft:** palette that complements the product's colours, lighting with intent, set design and props that carry the idea, depth, one focal point, clean space for type; physically accurate shadows, reflections and contact; a campaign photograph's focus and colour grade.
- **Named clichés to avoid:** plain product shots, empty backgrounds, catalogue looks, random floating particles, generic bokeh, stock-photo staging, borders, mock-up frames, watermarks.
- **Copy as an idea:** a 2–5 word headline that lands the idea (a twist, promise or play on words, never a caption of the picture), at most one supporting line, set like a senior designer (typeface for the product's personality, size and weight contrast, hierarchy, never over the product). Same fences: no prices, numbers, specs, claims, certifications, brands, logos, web addresses or calls to action unless in the brief or on the product.
- **15 creative territories** (was 12 starting points), each a named technique: visual metaphor, editorial still life, cinematic story, scale play, the decisive moment, graphic pop, luxury set, photographic surrealism, real life elevated, bold minimalism, origin world, culture and attitude, nature as the stage, type-led idea, striking contrast.
- **New rounds get new territories** (with plan 15): `usedAngles` reads the chat's saved prompts; `creativeAngles(key, count, used)` shuffles by the press key and puts used territories last.
- Same model (`gpt-image-2.5-flare-edit`), same cost, no other language model.

## Design

- Principle: brief the renderer like a creative team; constrain only identity, honest copy and cost.
- Invariants: 3 (same press, same territories, same saved prompts), 9 (the user's words are still tidied by `cleanBrief`; `[n]` can't reach the prompt). No schema change: `creative-v2` fits `Generation_direction_key`; the longest prompt (500-character brief, longest insight) stays under 4000 characters (tested).

## Verification

- Run: lint, typecheck, `npm test` (63, new: v2 process and fences, unused territories first, longest prompt fits), build, `check:db`.
- Not run, by the user's choice: real generations.

## Result

Built with plan 15; see the commit.
