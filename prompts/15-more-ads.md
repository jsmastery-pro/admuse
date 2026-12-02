# 15 · More ads in the same chat

Status: review

**Request:** "Why do i also get this issue of generating ads isn't connected yet" → "It should just be in same chat and allow creating or generating more images one after another and edit whichever they like, no?"

## Goal

Inside a saved chat, Generate works: the user types new words, presses Generate, and a new round of ads from the chat's same product photo appears under the earlier ones ("Ad 3", "Ad 4", …). They can generate again and again, and Edit, Background, Remove, Headline, Resize and Download work on any ad from any round. "Retry failed" works too: it makes the failed ads of that reply again, charged again and refunded again if they fail.

## Out of scope

- A new photo inside a saved chat (one chat = one product photo, plan 06). A new photo is a new chat.
- Variation pills in the chat composer: a round makes as many ads as the chat's first round (below).
- Detecting all-black results (plan 14's follow-up; separate plan).
- Schema changes: none are needed.

## Decisions

- **One chat, one photo, many rounds** because the chat is the product's working space: each round is a new `generate` Message whose jobs use the chat's upload Asset as their source. `photoAssetId` stays null on later rounds (no CHECK needs it), so the photo isn't repeated in the conversation.
- **Round size = the chat's first round, capped by the plan** (Free 2; Pro what they chose, 2 or 4) because it keeps the composer as designed (no new pills) and respects the choice made when starting. The server decides it from the database; the browser's number is only for the cost line.
- **Directions rotate across rounds** because the same two directions every time give Free users the same two looks. Round k, variation n gets direction `((k − 1) × size + n − 1) mod 4 + 1`: Free sees studio + lifestyle, then bold colour + low-key, then studio + lifestyle… Pro with 4 gets all four every round. Same keys and templates as today (`-v3` with insight, `-v2` without): no new direction version.
- **The insight is read again from the photo** (`confirmUpload`: one free Admin API read, before the transaction). If Cloudinary doesn't answer, the round uses `-v2` rather than failing (plan 14's rule: degrade, never block).
- **Retry = new jobs, never re-opened ones** because status only moves forward (invariant 4) and a failed job's refund is already final. Retry saves a new Message copying the failed reply's action, text and source, with one job per failed ad: generate jobs copy their saved prompt and direction exactly; edit jobs re-derive their request with the new press key (`editRequest`). Charged per job like the original.
- **The preview switches to the new round** when its first ad finishes (client, saved with `selectAd`), because the user just asked for those. The server's auto-select rule (plan 09) stays as it is.
- **Sample chats can't generate more** (their photo is a `sample/…` placeholder, not in Cloudinary): refused with "Sample chats can't make new ads", like sample edits.

## Context

- `components/studio/chat-studio.tsx` (lines 209, 299: the two `NOT_CONNECTED` placeholders), `composer.tsx`.
- `app/(app)/(studio)/actions.ts` (`createChat`, `editAd`), `lib/data/chats.ts` (`createChatWithPhoto`), `lib/data/edits.ts` (`queueEdit`, `findVersion`), `lib/data/usage.ts` (`charge`), `lib/jobs/run.ts`, `lib/jobs/transitions.ts`, `lib/actions/ad-direction.ts`, `lib/cloudinary/uploads.ts` (`confirmUpload`), `lib/data/labels.ts`.
- Migration CHECKs: `Message_source_iff_not_generate`, `Message_text_required`, `Generation_message_iff_not_rendition`.
- Plans 06, 07, 08, 09 (which left both buttons unconnected), 12, 14.

## Design

- **Principle:** one append-only conversation: every press adds a message and new jobs; nothing earlier is rewritten. Rounds, retries and edits are all the same shape (message → jobs → child assets), so labels, versions, polling, charging and refunds already work for them.
- **Data:** no schema change. New rows only: `Message(action generate, text, photoAssetId null, sourceAssetId null)` and its `Generation`s with `sourceAssetId` = the chat's upload Asset.
- **Flow (Generate in a chat):**
  1. `generateMore({ chatId, prompt, idempotencyKey })`: `requireUserId()`, zod, `getEntitlements()`.
  2. `chatPhoto(userId, chatId)` [database read]: the chat's upload Asset and its first round's size; null → "not found"; `sample/` → refused.
  3. `confirmUpload(userId, photo.publicId)` [network, free]: the insight from the photo's context; failure → no insight.
  4. `queueRound(userId, …)` [transaction]: tombstone check → Message (unique key) → `charge(size × 1)` → `size` jobs with saved prompts and rotated directions → bump `Chat.updatedAt`.
  5. `after(() => runJobs(...))` [network], `refresh()`.
- **Flow (Retry failed):** `retryFailed({ chatId, messageId, idempotencyKey })` → `queueRetry` [transaction]: the message must be this user's, in this chat, with failed jobs → new Message (copy) → `charge(failed count × cost)` → one job per failed one → `after(runJobs)`.
- **Invariants:** 1 (every read and write filtered by `userId`; the composite same-chat keys refuse a foreign asset), 2 (charge in the transaction, conditional), 3 (Message unique key; a repeat returns the queued jobs, charges nothing), 4 (failed jobs never move again), 5 (the Admin API read is before the transaction), 8 (results still at `generations/<id>`), 9 (zod on both actions), 10 (Admin API read has its timeout).
- **Failure modes:** refused charge → nothing saved. Crash after commit, before `after()` → a repeat press re-kicks the queued jobs; otherwise lesson 12's sweeper. Provider failure → `fail()` refunds, Retry is offered. Cloudinary down at step 3 → round uses `-v2`.
- **Trade-offs:** rejected "add the new jobs to the first message" (one reply growing forever; the prompt that made them would be lost). Rejected a Variations picker in the chat (not in the design; the first round's choice is enough).

## Cost

- Generate in a chat: round size (Free 2, Pro 2 or 4). Retry: 1 per failed ad.
- This plan's real check: **2 generations** (one follow-up round on a real chat). Retry is proven against the database (`check:credits`, jobs failed by hand, nothing sent); a real retry only if you want it (+1–2).

## Steps

- [ ] 1. `directionForRound(round, n, size, withInsight)` in `ad-direction.ts` + tests (check: `npm test`).
- [ ] 2. `chatPhoto`, `queueRound`, `queueRetry` in `lib/data/` (check: `check:credits` new cases: repeat key returns the same jobs and charges once; over-limit saves nothing; other user's chat → not found; sample chat refused; retry copies prompts, charges only failed ones, leaves failed rows failed; ledger balances).
- [ ] 3. `generateMore` and `retryFailed` actions (check: `check:auth` lists them; typecheck).
- [ ] 4. Studio: Generate and Retry call them; cost line uses the round size; preview switches to the new round; `NOT_CONNECTED` removed (check: lint, build, 1440 and 390 px).
- [ ] 5. Real check: one round on a real chat (2 generations).
- [ ] 6. Close out: Result, What we learned, AGENTS.md line proposals.

## Files

- Change: `lib/actions/ad-direction.ts` (+ tests), `lib/data/chats.ts` (or new `lib/data/rounds.ts`), `app/(app)/(studio)/actions.ts`, `components/studio/chat-studio.tsx`, `components/studio/composer.tsx`, `scripts/check-credits.ts`, `prompts/README.md`.

## Acceptance criteria

- WHEN a user presses Generate in a saved chat with new words THE APP SHALL add their message and a reply with N new ads from the chat's photo, N = the first round's size within the plan's limit, charged N.
- WHEN the same press is retried THE APP SHALL return the same jobs and charge nothing more.
- WHEN generations left < N THE APP SHALL save nothing and say so.
- WHEN a round finishes THE APP SHALL show its first ad in the preview, named after the earlier ones ("Ad 3").
- WHEN a user presses Retry failed THE APP SHALL queue one new job per failed ad, charged, and keep the failed ones as they were.
- WHEN the chat is a sample or someone else's THE APP SHALL refuse without saving.

## Verification

`npm run lint`, `typecheck`, `test`, `build`, `check:credits`, `check:db`; browser at 1440 and 390 px on `next start`; one real round (2 generations) on the perfume or speaker chat, then Edit-free checks (select, headline) on a round-2 ad. Principle check: double-submit the same press key and see one message, one charge.

## Risks and open questions

- The studio direction's all-black result (plans 08, 14) can come back in a round and is charged as a success until the result-check plan.

## Result

## What we learned
