# 05 · Database

Status: done

<!-- review → approved → done, or dropped. Only the user approves. -->

**Request:** "Create the database we planned using the prisma skills, exactly as written in our data model document, in one first migration. Then move the sample chats into it as development data for my account and read them from the database instead of the sample file, so each user only ever sees their own. If anything we planned doesn't fit Prisma, ask me before changing it."

## Goal

AdMuse has a real Postgres database holding the six tables in `docs/data-model.md`, created by one committed migration `init`. The studio's sidebar, chat pages and usage pill read from it, and every read is filtered by the signed-in user's id. After `npx prisma db seed`, the account named by `SEED_USER_ID` sees the same five sample chats as today, now stored as rows. A second account sees none of them, and opening one of their URLs gives the same 404 as a missing chat.

## Out of scope

- Writes from the app: sending a prompt, jobs, charging, refunds, selecting an ad, headlines. Those are lessons 6 to 10. The schema is ready for them; no code writes yet except the seed.
- Cloudinary and signed URLs (lessons 6 and 7). Seeded images use placeholder public ids (see Decisions).
- `lib/entitlements.ts` and Clerk Billing limits. The usage pill keeps the Free numbers (10 and 2) as a named placeholder.
- The `user.deleted` webhook, `npm run sweep`, `npm run audit:credits` (lesson 12). The cascade they rely on is proven here.
- The data model's open questions (§8): orphaned uploads, the webhook exception, the upscale price. Only the composite-key question is answered here: it fits.

## Decisions

- **The model fits Prisma 7.10.1 as written, with no changes.** I checked before planning: the full schema below passed `prisma validate` and its migration ran on a throwaway local Prisma Postgres. Every rule then held: the composite "same chat" keys (including `Chat(selectedAssetId, id)`, the mixed optional/required pair §8 worried about), both partial indexes and all 18 CHECKs. Inserts that broke a rule were refused, and deleting a user cascaded through all five child tables. Prisma expresses everything except the CHECKs, which go into the `--create-only` migration as SQL, as the model planned.
- **Database: Prisma Postgres** from `npx create-db`, with a `postgres://` URL in `DATABASE_URL` *(user's choice)*. The user claims it within 24 h, or it is deleted.
- **Packages, pinned** *(user's choice)*: `prisma@7.10.1` (dev), `@prisma/client@7.10.1`, `@prisma/adapter-pg@7.10.1`, `dotenv`, `tsx` (dev), `zod`.
- **Images: placeholder public ids** *(user's choice)*. Seeded Assets get `publicId` values like `sample/perfume-silk` and `cloudinaryAssetId` values like `sample-perfume-silk`. `lib/data/images.ts` turns an Asset into display data. For now it looks `sample/…` ids up in a dev table (`lib/data/placeholders.ts`, the Unsplash URLs and alt text moved from `sample/photos.ts`), and any other id renders as "image unavailable". The Cloudinary lesson replaces that one function with URL signing. No URL is stored.
- **Seed account: `SEED_USER_ID` in `.env`** *(user's choice)*, named in `.env.example`. Seed row ids are a hash of (account id, sample key), formatted as a uuid. A rerun inserts nothing and deletes nothing (`skipDuplicates`), and a second account gets its own copy. Principle: an idempotent seed.
- **`user_other` is seeded too**, with its one chat, to prove "not yours = not found". `chat_unreachable` goes away: stopping the database shows the error state honestly.
- **`Ad.id` = `Generation.id`.** One id stays the same from queued to succeeded. `Chat.selectedAssetId` maps to that asset's `generationId`, and `Message.sourceAssetId` maps to `editOfAdId` the same way. The UI types in `lib/data/types.ts` don't change.
- **The assistant message is derived** from the message's Generations (as the model says). Its id is `<messageId>:reply` and its time is the first job's `createdAt`.
- **Usage reads `UsageMonth`** for the current UTC month (0 if there is no row), not a recount of the ledger. The seed writes each month's `used` as the sum of its non-failed costs, so the audit invariant holds from the first row.
- **Chat ids from the URL are checked with zod** (`z.uuid()`) in `lib/data/chats.ts`. A non-uuid returns null and gives a 404, never reaching Postgres as a cast error.
- **Seed timestamps are relative to when the seed runs**, as the sample store was relative to the request. They don't move afterwards, so "2 minutes ago" ages. The seeded queued and running jobs stay that way until the sweeper exists. That is fine for development data, and it shows the waiting states.
- **Generated client at `lib/generated/prisma`**, git-ignored, rebuilt by a `postinstall: prisma generate` script, so a fresh clone, `typecheck` and `build` all have it.
- **Config file `prisma7.config.ts`** (Prisma 7.10 naming, AGENTS.md gotcha), starting with `import "dotenv/config"`.
- **Commit first:** `docs/data-model.md` and the AGENTS.md line about it are uncommitted. Step 1 commits them as they are.

## Context

- Read: `docs/data-model.md` (all), `AGENTS.md`, `lib/data/{types,chats,usage}.ts`, `lib/data/sample/{store,photos}.ts`, `lib/auth.ts`, `lib/validation.ts`, `app/(app)/(studio)/{layout,page,error}.tsx`, `app/(app)/(studio)/c/[chatId]/page.tsx`, `components/studio/chat-studio.tsx` (how ad ids are used), `next.config.ts`, `package.json`, `.env.example`.
- Skills: `prisma-cli` (loaded); `prisma-client-api` and `prisma-postgres-setup` load at build time.
- Probe: Prisma 7.10.1 in `/tmp/admuse-schema-probe`, `prisma validate`, `migrate diff --from-empty --script` and `db execute` against `prisma dev`. The database was then removed.
- Docs to read at build time: Prisma 7's Next.js guide (driver adapter, `globalThis` singleton), `partialIndexes` preview, `migrate dev --create-only`, `db seed` config, PostgreSQL docs on `MATCH SIMPLE` foreign keys and `NO ACTION` timing.
- Builds on plan 02 (the `lib/data/` contract) and plan 03 (`requireUserId()`).

## Design

- **Principle:** *the database is the last line of defense.* Ownership and "same chat" are enforced by composite foreign keys, and shape rules by CHECKs, so a bug in a later lesson shows up as a refused write, not as wrong data. Reads filter by `userId` at the top of each query. Children follow from the chat through keys that already include `userId`.
- **Data:** the six tables, four enums, indexes and foreign keys in Appendix A, plus the 18 CHECKs in Appendix B. Migration `prisma/migrations/<ts>_init/migration.sql`, created with `--create-only`, the CHECK SQL appended, then applied. No data exists yet, so nothing is at risk.
- **Flow (reads, one request):**
  1. `requireUserId()`, as today.
  2. Sidebar `[db]`: `chat.findMany({ where: { userId }, orderBy: { updatedAt: "desc" } })`, selecting each chat's first upload Asset for the thumbnail. Uses index `(userId, updatedAt DESC)`.
  3. Chat page `[db]`: zod-check `chatId`, then `chat.findFirst({ where: { id, userId } })` with its messages (oldest first), each message's generations and their result assets, and the selected asset's `generationId`. Null means 404.
  4. Usage `[db]`: `usageMonth.findUnique({ userId_month })`, giving `used` or 0.
  5. Map rows to `lib/data/types.ts`. `images.ts` supplies the URLs.
  No transactions, no network calls besides Postgres.
- **Flow (seed, `npx prisma db seed`):** `[tx]` upsert both Users → `createMany` Chats (no selection yet) → upload Assets → Messages → UsageMonth rows → Generations → result Assets → set `Chat.selectedAssetId` → `updatedAt` from the last message. All with `skipDuplicates` and in one transaction, so a crash leaves nothing half-made.
- **Invariants:**
  1. *Ownership:* every `lib/data` query starts `where: { userId }`. The composite keys make a child row of another user impossible, and `npm run check:db` proves it.
  2–4. *Credits, idempotency, forward-only status:* no code moves credits or status yet. The schema enforces them (`used >= 0`, unique keys, error and finishedAt CHECKs).
  6. *Immutable pixels:* nothing updates assets.
  7. *Derive cheap:* URLs and the assistant reply are derived on read.
  8. *Deterministic ids:* the seed's ids are deterministic too.
  9. *Validate at the boundary:* the URL `chatId` is checked with zod.
- **Failure modes:**
  - The database is unreachable: the query throws, and the studio's existing `error.tsx` shows "Couldn't load this chat". The sidebar has its own boundary (step 7 checks it).
  - The seed fails halfway: its one transaction rolls back, and rerunning is safe.
  - `migrate dev` hangs after applying (a known gotcha): trust `migrate status`.
  - The database is deleted after 24 h if unclaimed: "You need to" asks the user to claim it.
- **Trade-offs:**
  - Usage from the counter row, rather than `SUM` over the ledger: one indexed row read, the same number the charge will check, and drift is caught by the audit. Rejected: recounting on every page load.
  - Hashed seed ids, rather than delete-and-reinsert: reruns never destroy data. The cost is that old seed rows keep their original timestamps.
  - Placeholder public ids, rather than uploading to Cloudinary now: this plan stays one lesson, and the swap touches one function.

## Cost

0 generations and 0 Cloudinary credits. Nothing calls Cloudinary.

## Steps

- [x] 1. Commit `docs/data-model.md` and the pending AGENTS.md line (check: `git status` clean except new work).
- [x] 2. Install the six pinned packages; add `postinstall`, `db:seed` config and `check:db` scripts; git-ignore `lib/generated/` (check: `npm ls prisma @prisma/client @prisma/adapter-pg` shows 7.10.1).
- [x] 3. Create the database with `npx create-db`, put its `postgres://` URL in `.env` as `DATABASE_URL`, add `DATABASE_URL` and `SEED_USER_ID` to `.env.example`, and write `prisma7.config.ts` (check: `npx prisma migrate status` connects).
- [x] 4. Write `prisma/schema.prisma` (Appendix A); `migrate dev --name init --create-only`; append Appendix B to the SQL; apply; `prisma generate` (check: `migrate status` is up to date, and the SQL contains both partial indexes and 18 `CHECK`s).
- [x] 5. `lib/prisma.ts`: one `PrismaClient` with `PrismaPg`, kept on `globalThis` in dev (check: `typecheck`).
- [x] 6. `prisma/seed.ts`: the five chats for `SEED_USER_ID` and `chat_other` for `user_other`, with the content of `sample/store.ts`. Move the placeholder table to `lib/data/placeholders.ts` (check: the seed runs twice, and the row counts are the same after both runs).
- [x] 7. Rewrite `lib/data/chats.ts` and `usage.ts` on Prisma, add `lib/data/images.ts`, and delete `lib/data/sample/` and the `pause()` delays (check: `lint`, `typecheck`, `build`).
- [x] 8. `scripts/check-db.ts` (`npm run check:db`): inside a transaction it always rolls back, it inserts each kind of mismatched row and expects a refusal. It also checks that `listChats("user_other")` doesn't contain the seed account's chats and that `getChat(other, seededChatId)` is null (check: all ✅).
- [x] 9. Screenshots at 1440 and 390 px of `/`, `/c/<perfume>` and the other user's chat URL. Compare them with plan 02's screenshots (check: the same screens, and a 404 body for `chat_other`).
- [x] 10. Close out: Result, What we learned, the index, and the proposed AGENTS.md lines.

## Files

- Create: `prisma/schema.prisma`, `prisma/migrations/<ts>_init/migration.sql`, `prisma/migrations/migration_lock.toml`, `prisma7.config.ts`, `prisma/seed.ts`, `lib/prisma.ts`, `lib/data/images.ts`, `lib/data/placeholders.ts`, `scripts/check-db.ts`.
- Change: `package.json` (deps, `postinstall`, `check:db`), `package-lock.json`, `.gitignore` (`/lib/generated/`), `.env.example`, `lib/data/chats.ts`, `lib/data/usage.ts`, `lib/data/types.ts` (comment only), `prompts/README.md`.
- Delete: `lib/data/sample/` (`store.ts`, `photos.ts`).

## Acceptance criteria

- WHEN the migration is applied THE DATABASE SHALL have the tables, enums, foreign keys, indexes and CHECKs of `docs/data-model.md`, and `migrate status` SHALL be clean.
- WHEN the seed runs twice THE DATABASE SHALL hold the same rows as after one run.
- WHEN the seed account opens `/` THE SIDEBAR SHALL list its five chats newest first, with thumbnails, from Postgres.
- WHEN it opens a seeded chat THE PAGE SHALL show the same messages, ad states, selection and "Edit of ad 1" label as plan 02.
- WHEN any account opens a chat id that is another user's, missing, or not a uuid THE APP SHALL show the same not-found body.
- WHEN the usage pill renders THE COUNT SHALL be this UTC month's `UsageMonth.used` (0 for an account with no row).
- WHEN a row mixes users or chats, breaks a CHECK, or charges a month with no counter THE DATABASE SHALL refuse it.
- WHEN the database is unreachable THE STUDIO SHALL show its error state, not crash.

## Verification

- `npm run lint`, `npm run typecheck`, `npm test`, `npm run build` (runs `check:auth`).
- `npx prisma migrate status`; `grep -c CHECK prisma/migrations/*_init/migration.sql` gives 18.
- `npx prisma db seed` twice, with row counts per table printed after each run.
- **Principle check:** `npm run check:db`. Each of these must be refused: an asset in another user's chat, selecting an asset from another chat, a job sourcing another chat's image, a duplicate message key, an edit without a source, `used` below 0, a failed job without an error, a charge to a month with no counter, and a second live fill of the same ad. A user delete must cascade. `user_other` must see 0 of the seed account's chats.
- Prisma Studio: the six tables, with the seed account's rows.
- Pages at 1440 and 390 px, signed in as the seed account: `/`, the perfume chat, the sneaker chat (running), the skincare chat (failed). Also `chat_other`'s URL and `/c/not-a-uuid`, whose bodies must match a missing chat's.
- With a wrong `DATABASE_URL`: the error state shows.

## Risks and open questions

- `prisma dev` in the probe is PGlite-based. Prisma Postgres is real Postgres, so the CHECK and FK behaviour should match. `check:db` reproves it there.
- `createMany` with `skipDuplicates` emits `ON CONFLICT DO NOTHING`, which also swallows a conflict on a *different* unique key. The seed prints counts, so a silent skip would show.
- Cache Components: pages already read the request through `requireUserId()` inside Suspense, so Prisma queries there are dynamic. If the build complains about the seed's or the data layer's `new Date()`, add `connection()` (AGENTS.md gotcha).

## Appendix A · `prisma/schema.prisma` (validated on 7.10.1)

```prisma
generator client {
  provider        = "prisma-client"
  output          = "../lib/generated/prisma"
  previewFeatures = ["partialIndexes"]
}

datasource db {
  provider = "postgresql"
}

enum MessageAction {
  generate
  edit
  background
  remove
}

enum AssetKind {
  upload
  result
}

enum GenerationAction {
  generate
  edit
  background
  remove
  fill
  upscale
}

enum GenerationStatus {
  queued
  running
  succeeded
  failed
}

model User {
  id        String    @id
  createdAt DateTime  @default(now()) @db.Timestamptz
  deletedAt DateTime? @db.Timestamptz

  chats       Chat[]
  messages    Message[]
  assets      Asset[]
  generations Generation[]
  usageMonths UsageMonth[]
}

model Chat {
  id              String   @id @default(uuid(7)) @db.Uuid
  userId          String
  title           String
  selectedAssetId String?  @db.Uuid
  createdAt       DateTime @default(now()) @db.Timestamptz
  updatedAt       DateTime @default(now()) @db.Timestamptz

  user          User   @relation(fields: [userId], references: [id], onDelete: Cascade)
  selectedAsset Asset? @relation("SelectedAsset", fields: [selectedAssetId, id], references: [id, chatId], onDelete: NoAction, onUpdate: NoAction)

  messages    Message[]
  assets      Asset[]      @relation("ChatAssets")
  generations Generation[]

  @@unique([id, userId])
  @@index([userId, updatedAt(sort: Desc)])
}

model Message {
  id             String        @id @default(uuid(7)) @db.Uuid
  chatId         String        @db.Uuid
  userId         String
  action         MessageAction
  text           String?
  photoAssetId   String?       @db.Uuid
  sourceAssetId  String?       @db.Uuid
  idempotencyKey String
  createdAt      DateTime      @default(now()) @db.Timestamptz

  user        User   @relation(fields: [userId], references: [id], onDelete: Cascade)
  chat        Chat   @relation(fields: [chatId, userId], references: [id, userId], onDelete: NoAction, onUpdate: NoAction)
  photoAsset  Asset? @relation("MessagePhoto", fields: [photoAssetId, chatId], references: [id, chatId], onDelete: NoAction, onUpdate: NoAction)
  sourceAsset Asset? @relation("MessageSource", fields: [sourceAssetId, chatId], references: [id, chatId], onDelete: NoAction, onUpdate: NoAction)

  generations Generation[]

  @@unique([userId, idempotencyKey])
  @@index([chatId, createdAt])
}

model Asset {
  id                String    @id @default(uuid(7)) @db.Uuid
  chatId            String    @db.Uuid
  userId            String
  kind              AssetKind
  parentId          String?   @db.Uuid
  generationId      String?   @unique @db.Uuid
  publicId          String    @unique
  cloudinaryAssetId String    @unique
  width             Int
  height            Int
  bytes             Int
  format            String
  headline          String?
  createdAt         DateTime  @default(now()) @db.Timestamptz

  user       User        @relation(fields: [userId], references: [id], onDelete: Cascade)
  chat       Chat        @relation("ChatAssets", fields: [chatId, userId], references: [id, userId], onDelete: NoAction, onUpdate: NoAction)
  parent     Asset?      @relation("AssetTree", fields: [parentId], references: [id], onDelete: NoAction, onUpdate: NoAction)
  children   Asset[]     @relation("AssetTree")
  generation Generation? @relation("GenerationResult", fields: [generationId], references: [id], onDelete: NoAction, onUpdate: NoAction)

  selectedBy      Chat[]       @relation("SelectedAsset")
  photoFor        Message[]    @relation("MessagePhoto")
  sourceFor       Message[]    @relation("MessageSource")
  generationsFrom Generation[] @relation("GenerationSource")

  @@unique([id, chatId])
}

model Generation {
  id             String           @id @default(uuid(7)) @db.Uuid
  chatId         String           @db.Uuid
  userId         String
  messageId      String?          @db.Uuid
  action         GenerationAction
  sourceAssetId  String           @db.Uuid
  status         GenerationStatus @default(queued)
  cost           Int
  usageMonth     DateTime         @db.Date
  idempotencyKey String
  providerTaskId String?          @unique
  error          String?
  createdAt      DateTime         @default(now()) @db.Timestamptz
  startedAt      DateTime?        @db.Timestamptz
  finishedAt     DateTime?        @db.Timestamptz

  user        User       @relation(fields: [userId], references: [id], onDelete: Cascade)
  chat        Chat       @relation(fields: [chatId, userId], references: [id, userId], onDelete: NoAction, onUpdate: NoAction)
  message     Message?   @relation(fields: [messageId], references: [id], onDelete: NoAction, onUpdate: NoAction)
  sourceAsset Asset      @relation("GenerationSource", fields: [sourceAssetId, chatId], references: [id, chatId], onDelete: NoAction, onUpdate: NoAction)
  usage       UsageMonth @relation(fields: [userId, usageMonth], references: [userId, month], onDelete: NoAction, onUpdate: NoAction)
  result      Asset?     @relation("GenerationResult")

  @@unique([userId, idempotencyKey])
  @@index([messageId])
  @@index([createdAt], map: "Generation_live_createdAt_idx", where: raw("status = ANY (ARRAY['queued'::\"GenerationStatus\", 'running'::\"GenerationStatus\"])"))
  @@unique([sourceAssetId, action], map: "Generation_one_rendition_key", where: raw("action = ANY (ARRAY['fill'::\"GenerationAction\", 'upscale'::\"GenerationAction\"]) AND status = ANY (ARRAY['queued'::\"GenerationStatus\", 'running'::\"GenerationStatus\", 'succeeded'::\"GenerationStatus\"])"))
}

model UsageMonth {
  userId String
  month  DateTime @db.Date
  used   Int      @default(0)

  user        User         @relation(fields: [userId], references: [id], onDelete: Cascade)
  generations Generation[]

  @@id([userId, month])
}
```

Notes: `uuid(7)` ids are made by Prisma Client, not by the database, so raw SQL inserts must supply ids. Each child has its own `userId → User` cascade, and its same-chat keys are `NO ACTION`. Postgres checks those at the end of the statement, so one `DELETE FROM "User"` removes everything (proven in the probe).

## Appendix B · CHECK constraints (appended to the `init` migration)

```sql
ALTER TABLE "Chat" ADD CONSTRAINT "Chat_title_length" CHECK (char_length("title") BETWEEN 1 AND 80);
ALTER TABLE "Message" ADD CONSTRAINT "Message_text_length" CHECK ("text" IS NULL OR char_length("text") BETWEEN 1 AND 500);
ALTER TABLE "Message" ADD CONSTRAINT "Message_text_required" CHECK ("action" NOT IN ('generate', 'edit') OR "text" IS NOT NULL);
ALTER TABLE "Message" ADD CONSTRAINT "Message_source_iff_not_generate" CHECK (("action" = 'generate') = ("sourceAssetId" IS NULL));
ALTER TABLE "Asset" ADD CONSTRAINT "Asset_sizes_positive" CHECK ("width" > 0 AND "height" > 0 AND "bytes" > 0);
ALTER TABLE "Asset" ADD CONSTRAINT "Asset_upload_format" CHECK ("kind" = 'result' OR ("format" IN ('jpg', 'png', 'webp') AND "bytes" <= 10485760));
ALTER TABLE "Asset" ADD CONSTRAINT "Asset_headline_on_results" CHECK ("kind" = 'result' OR "headline" IS NULL);
ALTER TABLE "Asset" ADD CONSTRAINT "Asset_headline_length" CHECK ("headline" IS NULL OR char_length("headline") <= 80);
ALTER TABLE "Asset" ADD CONSTRAINT "Asset_upload_has_no_parent" CHECK (("kind" = 'upload') = ("parentId" IS NULL));
ALTER TABLE "Asset" ADD CONSTRAINT "Asset_upload_has_no_generation" CHECK (("kind" = 'upload') = ("generationId" IS NULL));
ALTER TABLE "Generation" ADD CONSTRAINT "Generation_message_iff_not_rendition" CHECK (("action" IN ('fill', 'upscale')) = ("messageId" IS NULL));
ALTER TABLE "Generation" ADD CONSTRAINT "Generation_cost_nonnegative" CHECK ("cost" >= 0);
ALTER TABLE "Generation" ADD CONSTRAINT "Generation_error_iff_failed" CHECK (("status" = 'failed') = ("error" IS NOT NULL));
ALTER TABLE "Generation" ADD CONSTRAINT "Generation_error_length" CHECK ("error" IS NULL OR char_length("error") <= 300);
ALTER TABLE "Generation" ADD CONSTRAINT "Generation_finished_iff_done" CHECK (("status" IN ('succeeded', 'failed')) = ("finishedAt" IS NOT NULL));
ALTER TABLE "Generation" ADD CONSTRAINT "Generation_queued_not_started" CHECK ("status" <> 'queued' OR "startedAt" IS NULL);
ALTER TABLE "UsageMonth" ADD CONSTRAINT "UsageMonth_month_first_day" CHECK ("month" = date_trunc('month', "month")::date);
ALTER TABLE "UsageMonth" ADD CONSTRAINT "UsageMonth_used_nonnegative" CHECK ("used" >= 0);
```

18 constraints, one per CHECK in `docs/data-model.md` (`Asset_upload_format` holds both the format list and the 10 MB cap, as the document writes them).

## Result

Built as planned on Prisma 7.10.1 and Prisma Postgres. **The data model went in exactly as written** (six tables, four enums, the composite "same chat" foreign keys, both partial indexes and the 18 CHECKs) in one migration, `20261127090449_init`. Nothing in it needed to change for Prisma.

- **Database:** `migrate status` is clean. The seed account is `user_3MehIEfFU0SPCwaf7mnLHAqLxPY` (`SEED_USER_ID` in `.env`).
- **Seed:** run 1 wrote User 2, Chat 6, Message 7, Asset 11, Generation 11, UsageMonth 2. Run 2 wrote nothing and printed "already seeded".
- **Reads:** `lib/data/chats.ts` and `usage.ts` are Prisma queries that start with `where: { userId }`. `lib/data/images.ts` turns public ids into display data. `lib/data/sample/` is deleted.
- **`npm run check:db`:** 18/18 ✅. Each forbidden write was refused by the constraint meant for it: `Asset_chatId_userId_fkey`, `Chat_selectedAssetId_id_fkey`, `Generation_sourceAssetId_chatId_fkey`, `Message_userId_idempotencyKey_key`, `Message_source_iff_not_generate`, `UsageMonth_used_nonnegative`, `Generation_error_iff_failed`, `Generation_userId_usageMonth_fkey` and `Generation_one_rendition_key`. A user delete cascades through all five tables. `lib/data` returns null for another user's chat, a missing one and a non-uuid. Every case rolls back, and the row counts are unchanged afterwards.
- **Browser** (`next build && next start`, headless Chrome):
  - Signed in as the seed account (a 5-minute Clerk sign-in ticket), the perfume, sneaker, skincare and home screens match plan 02 at 1440 and 390 px (`scrollWidth` 390). The pill shows "3 generations left" (7 used this month).
  - Signed in as the test account, the sidebar is empty and the pill reads 10 left. The seed account's perfume URL, a random uuid and `not-a-uuid` all show the same body (same text hash). The seed account gets the same screen for `user_other`'s chat.
- **Database down** (`DATABASE_URL` on a closed port): the header shows "Usage unavailable", the sidebar "Couldn't load your chats" and the page "Couldn't load this chat", each with a retry.
- `lint`, `typecheck`, `npm test` (5/5) and `build` (with `check:auth`) pass.

**Differences from the plan:**

- **Seed order.** The first run was refused by `Message_sourceAssetId_chatId_fkey`: the edit message pointed at ad 1's result image before that image existed. The seed now writes each prompt in order: photo → message → jobs → results. The key caught a real ordering bug, and the transaction left nothing behind.
- **Seed idempotency** is "skip an account whose sample chats exist", not `skipDuplicates` per table. A re-run can't half-insert, and it doesn't hide a conflict on another unique key.
- **Placeholder public ids include an account hash** (`sample/<hash>/perfume-silk`). `Asset.publicId` is globally unique, so a second seeded account needs its own ids.
- **Layout error boundaries (new).** `error.tsx` doesn't cover its own layout, so with the database down the sidebar and the pill took down the whole screen. `components/studio/inline-error.tsx` (`catchError` from `next/error`) now wraps both.
- **`sslmode=verify-full`** in `.env`. `pg` already treated `require` that way and warned on every connection. Saying it explicitly keeps the behaviour and drops the warning.
- A pill message with no text shows its action's name ("Background", "Remove"). No pills exist yet.

**Spent:** 0 generations and 0 Cloudinary credits.

## What we learned

- **The database caught the first bug before any app code ran.** The composite "same chat" foreign key refused the seed's out-of-order edit. That is the plan's principle in action: a mistake becomes a refused write, not wrong data.
- **Error boundaries follow the tree, not the screen.** Moving reads from a static store to a network database means the layout can fail now too, and a route's `error.tsx` only catches below its layout. Every data read in a layout needs its own small boundary.
- **Checking refusals needs one transaction per case.** After a refused statement, Postgres rejects everything else in that transaction. `check:db` builds a fixture, tries one write and rolls back, for each case.
- **Testing as a real user doesn't need their password.** A short-lived Clerk sign-in ticket (Backend API) plus `signIn.create({ strategy: "ticket" })` signs a headless browser in as a given account in development.

**One prompt that would have done this in one pass:** "Build `docs/data-model.md` as one Prisma 7 migration with the CHECKs appended to a `--create-only` migration. Seed the sample chats for `SEED_USER_ID` in one transaction, turn by turn so edits follow their sources, with deterministic ids. Switch `lib/data` to Prisma scoped by `userId`. Wrap every data read in a layout in its own `catchError` boundary. Prove the refusals and ownership with a rollback-only check script, then sign in as the seed account in a headless browser with a Clerk sign-in ticket for screenshots."
