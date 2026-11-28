# 06 · Uploads

Status: done

<!-- review → approved → done, or dropped. Only the user approves. -->

**Request:** "Connect Cloudinary using the cloudinary skills and make the product photo upload work. Upload straight from the browser to a private place in the user's folder that our server picks and signs, and when they press Generate, check with Cloudinary that the file really is this user's image before saving the chat with it. Show photos only through signed URLs, and add a script that proves unsigned and other users' requests are refused."

## Goal

On `/`, a signed-in user picks a product photo and it goes straight from the browser to Cloudinary, as a private (`authenticated`) image at a path our server chose and signed: `users/<userId>/uploads/<uuid>`. The status line says "Uploading photo…", then "Photo ready". When they press Generate, the server asks Cloudinary's Admin API about that exact file, checks it's theirs, private, a JPG/PNG/WebP and at most 10 MB, and only then saves the chat, the photo and the prompt in one transaction and opens `/c/<chatId>`. Every Cloudinary image the browser sees is a URL the server signed. `npm run check:uploads` proves, against the real account, that unsigned uploads, tampered signatures, other users' paths and unsigned image URLs are all refused.

## Out of scope

- Generating ads, jobs, charging and refunds (lessons 7 and 10). Generate saves the chat and prompt only; no `Generation` rows, no credit moves. The variation count isn't stored (the model derives it from the jobs, which don't exist yet).
- The results preset and `npm run setup:cloudinary` (lesson 7).
- Deleting orphaned uploads (photos picked but never sent): the lesson 12 sweeper. This plan only puts them where it can find them.
- Uploading a photo in a follow-up message inside a saved chat (`/c/[id]`'s composer stays as it is).
- Clerk Billing limits: usage keeps the Free placeholder.

## Decisions

- **Node SDK `cloudinary@2.11.0`, pinned** *(user's choice)*, server-only. Used for upload signatures (`utils.api_sign_request`), signed delivery URLs (`url(…, { sign_url: true, type: "authenticated" })`) and the Admin API (`api.resource`). No `next-cloudinary`: its `CldImage` builds unsigned URLs (blocked by strict transformations) and its widget's signature endpoint signs whatever params the browser sends, which AGENTS.md forbids.
- **Account: the user adds `CLOUDINARY_URL`** *(user's choice)* (`cloudinary://<key>:<secret>@<cloud>`) to `.env`; named in `.env.example`. The SDK reads it itself. No `NEXT_PUBLIC_` Cloudinary values: the server action returns the upload URL and the api key with the signature.
- **Generate saves the chat and opens it** *(user's choice)*: one transaction writes User (upsert), Chat, the upload Asset and the generate Message, then `refresh()` and `redirect("/c/<id>")`. Lesson 7 adds the jobs to this same transaction.
- **Upload on pick** *(user's choice)*: Generate is then instant. A replaced or abandoned photo is an orphan under the user's prefix, for the sweeper.
- **Path: `users/<userId>/uploads/<uuid v4>`**, chosen by the server. The user id in the path is what makes "is this the user's file?" a check we can do: the browser can only upload where the server signed, and the server only signs under the caller's own prefix. It also lets account deletion and the sweeper clear a user by prefix (data model §8, answered).
- **Signed params, no upload preset.** The server signs `public_id`, `type=authenticated`, `overwrite=false`, `allowed_formats=jpg,png,webp`, `timestamp` (and `asset_folder=users/<userId>/uploads` if the account is in dynamic folder mode; in fixed mode the path is the folder). Every value is server-chosen and covered by the signature, so a preset adds no protection here, and there's one less Console setting to drift. Trade-off: changing upload behaviour needs a deploy, not a Console edit. `resource_type` is `image` in the endpoint path.
- **No unsigned upload preset exists.** `check:uploads` fails if one does, since its name would let anyone upload.
- **Size: checked after upload, not before.** Cloudinary has no per-request byte limit. The browser checks 10 MB first (convenience), the server's Admin API check refuses anything larger (the guarantee), and the database CHECK refuses it again. An oversized file is an orphan for the sweeper.
- **The confirm step trusts Cloudinary, not the browser.** Generate sends only the public id. The server (1) refuses any id not under `users/<callerId>/uploads/` without a network call, (2) calls `GET /resources/image/authenticated/<publicId>` with a 10 s timeout, and (3) validates the answer with zod: same `public_id`, `type: authenticated`, `resource_type: image`, format in jpg/png/webp, bytes ≤ 10 MB, width/height > 0. Width, height, bytes, format and `asset_id` stored on the Asset come from this answer, never from the browser. Not found and not yours give the same message.
- **Idempotency:** the browser makes a uuid when Generate is pressed and keeps it until the photo or prompt changes. A repeat (double click, retry after a timeout, server died after commit) hits P2002 on `Message (userId, idempotencyKey)` or `Asset.publicId`; we then look the message up by `(userId, key)` and open its chat. If there's no such message, the photo was already sent in another chat: "That photo is already in a chat. Choose it again."
- **Chat title:** the prompt, trimmed to 60 characters at a word boundary (new `chatTitle()` in `lib/validation.ts`, with tests). Fits the CHECK (1–80).
- **A deleted user can't write:** the transaction upserts the User row and refuses it if `deletedAt` is set.
- **Signed delivery URLs, built only in `lib/data/images.ts`** through `lib/cloudinary/urls.ts`. Product photos: `c_limit,w_800/f_auto/q_auto` (one transformation for every photo, so Cloudinary caches it once). Ad renditions (used from lesson 7): `c_fill,g_auto,w_<w>,h_<h>/f_auto/q_auto`, downloads add `fl_attachment:<name>`. These are stored results, not on-the-fly AI, so `f_auto` doesn't re-run any AI. Seeded `sample/…` ids keep their Unsplash placeholders until lesson 7 removes them.
- **Signed URLs don't expire** (SHA-1, 8 characters, in the path). Accepted for v1: they're deterministic, so they cache, and they are only rendered to the owner. Token-based expiring URLs are a premium Cloudinary feature; noted as a follow-up.
- **No Next image optimizer for Cloudinary URLs.** Cloudinary already resizes and picks the format; `ImageTile` sets `unoptimized` when the `src` is on `res.cloudinary.com`, so no `remotePatterns` entry is needed and `/_next/image` never caches private photos.
- **The new-chat preview stays the local `blob:` URL** of the user's own file; only stored images use signed URLs.
- **Server actions live in `app/(app)/(studio)/actions.ts`**: `startUpload()` and `createChat()`. Both start with `requireUserId()` (`check:auth` proves it). `lib/actions/` stays for the pill → provider/cost map (lesson 7).
- **Timeouts (invariant 10):** Admin API 10 s, via our own `withTimeout()` (the SDK's `timeout` never aborts). The browser upload 60 s via `AbortSignal.timeout`. The upload is retry-safe (fixed public id, `overwrite=false`), but we don't auto-retry: the user presses Replace.
- **Account settings the user turns on** (Console → Settings → Security): Strict transformations, and Restricted image types → Fetched URL. `check:uploads` proves both instead of trusting the Console.

## Context

- Read: `AGENTS.md`, `docs/data-model.md` (flows §4, Asset table, §8 open questions), `prisma/schema.prisma`, `lib/data/{chats,images,placeholders,types,usage}.ts`, `lib/auth.ts`, `lib/prisma.ts`, `lib/validation.ts`, `components/studio/{new-chat,upload-drop,composer,chat-studio}.tsx`, `components/ui/image-tile.tsx`, `app/(app)/(studio)/page.tsx`, `proxy.ts`, `scripts/check-auth.mjs`, `next.config.ts`, `.env.example`, `prompts/05-database.md`.
- Skills loaded: `cloudinary-upload` (signed vs unsigned, signature algorithm, access types, folder modes), `cloudinary-next` (why not the widget's signature endpoint; SDK server-only). At build: `cloudinary-transformations` for the URL strings, `prisma-client-api` for the transaction.
- Docs read: Upload API reference (`type`, `allowed_formats`, `overwrite`, `asset_folder`; signed uploads need no preset), Authentication signatures (sign every param except `file`, `cloud_name`, `resource_type`, `api_key`; 1 h validity), Delivery URL signatures (`s--<8 chars>--`, SHA-1 of transformation/public id + secret; mismatch = 401 with `x-cld-error`), Admin API get resource by public id (`/resources/image/authenticated/:public_id`; returns `asset_id`, `format`, `bytes`, `width`, `height`, `type`), Admin API config (`settings.folder_mode`), Control access to media (strict transformations: only eager, signed or allowed named transformations).
- Builds on plan 03 (`requireUserId()`, `check:auth`) and plan 05 (schema, `lib/data/`, `check:db`).

## Design

- **Principle:** *never trust the client; let the one who holds the secret decide.* The server picks where a file may go and signs it, Cloudinary enforces the signature, and before anything is saved the server asks Cloudinary (not the browser) what was actually stored. Plus *least privilege*: every image is private and each URL is a signed capability for one transformation of one image.
- **Data:** no schema change, no migration. Writes use the existing `User`, `Chat`, `Asset` (`kind: upload`), `Message` (`action: generate`) tables and their CHECKs.
- **Flow:**
  1. Pick → browser checks type and size (convenience).
  2. `startUpload()` server action: `requireUserId()` → public id `users/<userId>/uploads/<uuid>` → sign the params → return `{ uploadUrl, fields }`. No network call.
  3. **[network call, browser]** `POST https://api.cloudinary.com/v1_1/<cloud>/image/upload` with the file and the signed fields, 60 s timeout. Zod-parse the response: keep only `public_id`. Status: "Photo ready".
  4. Generate → `createChat({ publicId, prompt, idempotencyKey })` server action: `requireUserId()` → zod (uuid key, prompt ≤ 500, public id shape) → prefix check (must be the caller's).
  5. **[network call]** Admin API `resource(publicId, { type: "authenticated" })`, 10 s timeout, zod-validated. 404 / wrong owner / wrong shape → "We couldn't find that photo. Upload it again."
  6. **[transaction]** upsert User (refuse `deletedAt`) → create Chat (title from prompt) → create Asset (`kind: upload`, sizes and `cloudinaryAssetId` from step 5) → create Message (`generate`, text, `photoAssetId`, key). P2002 → look up the message by `(userId, key)` → its chat, or "already in a chat".
  7. `refresh()` → `redirect("/c/<chatId>")`. The chat page shows the prompt with the photo through a signed URL.
- **Invariants:**
  1. *Ownership:* signing only under the caller's prefix; the prefix check and the Admin API answer before any row; every row carries the caller's `userId`; reads unchanged (scoped). Other users' ids are refused the same way as missing ones.
  2. *Credits:* untouched; no Generation rows, so the ledger invariant (`used = SUM(cost)`) still holds.
  3. *Idempotency:* the Message key; a repeat returns the existing chat and writes nothing.
  5. *No transaction across a network call:* step 5 (network) finishes before step 6 (transaction) starts.
  6. *Pixels immutable:* `overwrite=false` is signed, so even a replayed signature can't replace a stored photo; `check:uploads` proves it.
  9. *Validate at every boundary:* action inputs, Cloudinary's upload response in the browser, the Admin API answer.
  10. *Timeouts:* both network calls; no automatic retries.
- **Failure modes:**
  - Step 2 fails (signed out): 401 from `requireUserId()`; the proxy already sent them to sign-in.
  - Step 3 fails or times out: nothing stored (or an orphan if Cloudinary stored it before the timeout). "Upload failed. Try again." Replace picks again with a new signature.
  - Signature older than 1 h: Cloudinary refuses; same message.
  - User abandons after step 3: orphan under `users/<id>/uploads/`; the sweeper (lesson 12) deletes those older than 24 h with no Asset row.
  - Step 5 times out or Cloudinary is down: nothing saved; "Cloudinary didn't answer. Try again." Same key on retry.
  - Step 6 fails: rolled back, nothing saved; retry with the same key.
  - Server dies after step 6 commits, before the redirect: the retry hits P2002 and opens the saved chat.
- **Trade-offs:**
  - *Direct browser upload with server-chosen signed params* vs *upload through our server*: no 10 MB bodies through Next (Server Actions refuse over 1 MB anyway) and no double bandwidth, at the cost of a confirm round-trip and possible orphans.
  - *Confirm with the Admin API* vs *trust the upload response the browser forwards*: one extra call (rate-limited Admin API, ~100 ms), but the browser can't lie about size, format or ownership.
  - *Owner in the path* vs *owner in a signed `context`/tag*: the path is readable and lets the sweeper and account deletion work by prefix; the trade-off is that the Clerk user id appears in the (signed, private) URL.
  - *Signed, non-expiring URLs* vs *token auth with expiry*: free and cacheable vs time-limited; a leaked URL works until the secret rotates.

## Cost

- Generations per user action: **0** (nothing is generated in this plan).
- Tests: **0 generations**. `check:uploads` uploads about six tiny images (a few KB), requests a handful of transformations and deletes everything it made. A real end-to-end test uploads one or two product photos.

## Steps

- [x] 1. Install `cloudinary@2.11.0` (pinned); `CLOUDINARY_URL` in `.env.example`; `lib/cloudinary/client.ts` (configured SDK, `withTimeout()`, `folderMode()`). (check: `npm run typecheck`; a one-off call prints the account's folder mode)
- [x] 2. `lib/cloudinary/uploads.ts`: `uploadPrefix(userId)`, `signUpload(userId)`, `confirmUpload(userId, publicId)` with zod. (check: typecheck)
- [x] 3. `lib/cloudinary/urls.ts` (`signedPhotoUrl`, `signedRendition`), `lib/data/images.ts` uses them for non-sample ids, `ImageTile` unoptimized for Cloudinary. (check: seeded chats still render; build)
- [x] 4. `scripts/check-uploads.ts` + `npm run check:uploads`, after the user turns on strict transformations and restricted fetch. (check: every case ✅ and nothing left in `checks/` or `users/user_check_*`)
- [x] 5. `chatTitle()` in `lib/validation.ts` with tests. (check: `npm test`)
- [x] 6. `createChatWithPhoto(userId, …)` in `lib/data/chats.ts` (the transaction and P2002 handling); `check:db` gains: a repeat key returns the same chat and writes nothing; a deleted user is refused. (check: `npm run check:db`)
- [x] 7. `app/(app)/(studio)/actions.ts`: `startUpload()`, `createChat()`. (check: `npm run check:auth` counts them)
- [x] 8. UI: `new-chat.tsx` and `upload-drop.tsx` upload on pick with status text, ignore a stale upload after Replace, Generate calls `createChat` (pending state, same key on retry). (check: real upload in the browser; row in Prisma Studio; asset `authenticated` in Cloudinary)
- [x] 9. Verification below, screenshots at 1440 px and 390 px.

## Files

- Create: `lib/cloudinary/client.ts`, `lib/cloudinary/uploads.ts`, `lib/cloudinary/urls.ts`, `app/(app)/(studio)/actions.ts`, `scripts/check-uploads.ts`.
- Change: `package.json` (+ lock; dependency and `check:uploads` script), `.env.example`, `lib/data/images.ts`, `lib/data/chats.ts`, `lib/validation.ts` (+ `validation.test.mjs`), `components/studio/new-chat.tsx`, `components/studio/upload-drop.tsx`, `components/ui/image-tile.tsx`, `scripts/check-db.ts`, `AGENTS.md` (at close-out, with approval).

## Acceptance criteria

- WHEN a user picks a valid photo THE APP SHALL upload it from the browser to `users/<theirId>/uploads/<uuid>` as an `authenticated` image, and show "Uploading photo…" then "Photo ready".
- WHEN an upload request is unsigned, carries a changed public id, type or extra parameter, or uses another user's path THE CLOUDINARY ACCOUNT SHALL refuse it.
- WHEN a user presses Generate THE APP SHALL confirm the file with the Admin API before writing any row, and SHALL refuse an id outside the caller's prefix, a missing file, a public file, a wrong format or a file over 10 MB.
- WHEN the confirm succeeds THE APP SHALL save User, Chat, Asset and Message in one transaction and open `/c/<chatId>` showing the prompt and the photo.
- WHEN Generate is repeated with the same key THE APP SHALL open the same chat and write nothing new.
- WHEN the browser shows a Cloudinary image THE URL SHALL be signed; the same URL unsigned, or with a changed transformation, SHALL return 401.
- WHEN an unsigned URL asks for a new transformation of an `upload`-type image, or for a fetched remote URL, THE ACCOUNT SHALL refuse it.

## Verification

- `npm run lint`, `npm run typecheck`, `npm test`, `npm run build` (runs `check:auth`, which should count 2 server actions).
- `npm run check:uploads`, each case printed with ✅/❌:
  1. Folder mode read; signing matches it.
  2. No unsigned upload presets.
  3. Upload with no signature → refused.
  4. Signed upload for `user_check_a` → stored, `authenticated`, under its prefix.
  5. Same signature with the public id changed to `user_check_b`'s path → 401; with `type=upload` → refused; with an extra `overwrite=true` → refused.
  6. A GIF with a valid signature → refused (`allowed_formats`).
  7. Replay of step 4's signature with a different file → the stored file is unchanged (`overwrite=false`).
  8. `confirmUpload("user_check_b", A's id)` → refused with no Cloudinary call; `confirmUpload("user_check_a", missing id)` → refused; `confirmUpload("user_check_a", A's id)` → the real sizes.
  9. A's photo: unsigned URL → 401; signed URL → 200; signed URL with its transformation changed → 401.
  10. Strict transformations: a public `upload` check image, unsigned `w_123` → refused while the original → 200. Restricted fetch: an unsigned `image/fetch/…` URL → refused.
  11. Cleanup: every check asset deleted.
- `npm run check:db`: plan 05's cases plus the repeat-key and deleted-user cases.
- **The principle, proven in the app:** in DevTools, call `createChat` with another user's public id (copied from `check:uploads` output): no rows, "We couldn't find that photo". Double-press Generate on a slow network: one chat in Prisma Studio.
- Browser: upload a real photo, Generate, land on `/c/<id>` with the photo; its `src` contains `/image/authenticated/s--`. Screenshots at 1440 px and 390 px of `/` during upload, ready, and the saved chat.
- Prisma Studio: one Chat, one `upload` Asset with Cloudinary's sizes, one `generate` Message. Cloudinary Media Library: the photo under `users/<id>/uploads/`, type authenticated.

## Risks and open questions

- Whether this account is in dynamic or fixed folder mode decides whether `asset_folder` is signed; step 1 reads it.
- Strict transformations and restricted fetch are Console settings only the user can turn on; `check:uploads` fails until they are.
- The Admin API is rate-limited (500/hour on Free); one call per Generate is fine for v1. If it ever bites, the upload response's signature (Cloudinary signs it with `api_sign_request` over `public_id` and `version`) can be verified instead.
- Next's `redirect()` from a server action called in a transition: confirm at build that the client follows it and that `refresh()` updates the sidebar.

## Result

Shipped as planned: picking a photo uploads it from the browser to `users/<id>/uploads/<uuid>` as an `authenticated` image with server-chosen signed params; Generate confirms it with the Admin API, saves User, Chat, Asset and Message in one idempotent transaction and opens `/c/<id>`; every Cloudinary image is a signed URL built in `lib/data/images.ts`; `npm run check:uploads` passes all 18 cases against the real account and deletes what it made. 0 generations spent.

Differences from the plan, and why:

- **The account is in fixed folder mode**, not dynamic: `FOLDER_MODE = "fixed"`, so `asset_folder` isn't signed and the public id's path is the folder. `check:uploads` caught it on its first run.
- **Strict transformations block even an unsigned original** ("Transformation / is not allowed"), so the strict check compares an unsigned `w_123` (401) with the same URL signed (200) instead of with the original.
- **The transaction has explicit limits** (`maxWait` 5 s, `timeout` 10 s): two simultaneous saves on the remote database exceeded Prisma's default 2 s to start a transaction.
- **The upload box grows with its contents** (`xl:shrink-0 xl:grow`, frame as a flex column): its `xl:min-h-56` overrode flex's content minimum, so the photo tile was squashed and then overflowed once the status line was added.
- **The chat page says "Saved. Generating ads isn't connected yet."** in the preview when a chat has prompts but no replies; `NOT_CONNECTED` lost its "Sample data" wording.
- Steps 5 to 7 were built before steps 1 to 4 were verified (they only needed the database), then committed in plan order once `CLOUDINARY_URL` was in.

One prompt that would have done this in one pass: *"Lesson 6, plan and build: signed direct-to-Cloudinary uploads (no preset, server-signed public_id under users/<id>/uploads/, authenticated, overwrite false, jpg/png/webp), an Admin API confirm before one idempotent transaction saves the chat, signed URLs only, and check:uploads. The account is in fixed folder mode, with strict transformations and restricted fetch on; CLOUDINARY_URL is in .env."*

## What we learned

The browser is never asked what it uploaded: the server decides where a file may go, Cloudinary enforces that with the signature, and before saving anything the server asks Cloudinary what's really there. Ownership is a path prefix only the server can sign for, so "is this yours?" is a string check plus one Admin API read, not a lookup table. And account settings are claims until a script proves them: the folder mode was not what we assumed.
