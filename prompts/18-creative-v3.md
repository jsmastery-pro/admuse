# 18 · Creative brief v3

Status: built, untested (Cloudinary's image quota is used up for December; the user tests)

**Request:** "Anything you would love to improve for creative ads prompt further so it produces even better ads even if user provides or says something like create ads for instagram or facebook etc" → "just build creative-v3"

## Goal

Generate makes strong ads from any brief, including briefs that only name a platform ("create ads for instagram") or a mood, without drawing the platform itself, and with type that survives every resize.

## Problems with creative-v2

- **Platform names reached the model as content.** The copy fence allows "brand names or logos … in the brief", and "instagram" was in the brief: the model could draw its logo, a phone mockup, likes or the word "Instagram".
- **Resizes could cut the headline.** Ads are 3:4; the 1:1 crop takes about an eighth off the top and bottom, where the headline usually sits.
- **Loose briefs** ("create highly aesthetic instagram ads") are instructions, not ideas; two ads of one press could land on similar headlines.

## Decisions

- **`readBrief`** (new): tidies the words (`cleanBrief`), takes platform names out (Instagram, IG, Facebook, FB, TikTok, Pinterest, LinkedIn, Snapchat, YouTube, social media, with a format word right after them such as "stories" or "reels", and the "for", "and" or article left dangling), and reads where the ad runs:
  - social (a platform named) → scroll-stopping: one bold focal point, strong contrast, very few words in large type readable on a phone;
  - print (poster, magazine, print, flyer, brochure, newspaper) → rich detail, refined type, calm layout;
  - outdoor (billboard, outdoor, bus stop or shelter, subway, metro) → the simplest idea, a very large product, three words at most;
  - none, or several kinds → bold enough for a feed, refined enough for print.
  - A brief that is only a platform ("instagram") becomes "nothing beyond where it runs, so find the idea in the product itself".
  - Rejected: keeping platform names and forbidding their logos; the model draws the words a prompt names (plan 08's lesson).
- **Never a mockup:** the artwork itself, flat and full-bleed; no phone, screen, app, post, billboard, magazine or poster shown in a scene; no platform logos, icons, usernames, likes or buttons.
- **Crop-safe layout:** headline, supporting line and the whole product stay inside the central square of the portrait frame, so 1:1, 4:5 and 16:9 keep them.
- **Copy voices** (`COPY_TONES`, 6): witty, warm, bold and minimal, sensory, provocative, aspirational. Each ad of a press gets a different one (`copyTones`, shuffled by the key's first digits; territories use its last digits).
- **Quoted words are used letter for letter:** the first quoted phrase is the headline, a second one the supporting line. Copy is written in the language of the brief. Hashtags and discounts are fenced like prices unless the user typed them.
- **Category hint:** with plan 14's insight, the prompt says what kind of product it is ("it is an electronics product"), so a loose brief still has an audience.
- Same territories as v2 (unused ones first, plan 17), same process, product rules and finish. `creative-v1` and `creative-v2` stay in the code for saved rows; `headlineSpace` treats all three as `top`.
- `creativePrompts(words, key, count, insight, used)` is now the one entry point for Generate (new chat and new rounds): territory and voice per ad.

## Design

- Principle: the user's words say what the ad is about; where it runs is direction, not content. Constrain only identity, honest copy, crops and cost.
- Invariants: 3 (same press, same territories and voices, same saved prompts), 9 (`cleanBrief` still strips `[n]`; the longest prompt, a 500-character brief with two 80-character quotes and the longest insight, stays under 4000 characters, tested for every territory and voice). No schema change: `creative-v3` fits `Generation_direction_key`. Cost unchanged.

## Verification

- Run: lint, typecheck, `npm test` (65: brief reading for 9 briefs, quoted words, platform names never sent, crop-safe and no-mockup lines, category hint, longest prompt fits, voices per press), build, `check:db` (all passed), `check:credits` (ok).
- Not run: real generations (quota used up, 54 of 50).

## Result

Built. Real comparison against creative-v2 waits for image credits.
