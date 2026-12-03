# AdMuse data model

Status: agreed with the user on 2026-11-27 in a design session. No tables exist yet; the database plan builds this.
Change it only with the user, and with a migration.

**Plan 19 (teams, 2026-12-03):** a `Workspace` now owns every chat, message, asset, job and monthly counter: a person's
Personal workspace (id = their Clerk user id) or a team (id = the Clerk organization id). `userId` on those rows only
says who did it. Migration `teams` added it by expand → backfill → contract; every existing row became its author's
Personal data. Where this document says "the user" owns something, read "the workspace".

**Principle:** one source of truth for each fact, and the database itself enforces every rule it can
(foreign keys, CHECKs, unique and partial indexes). Code bugs then show up as refused writes, not as wrong data.

## 1 · What the app remembers

| Thing | Lives in | Notes |
|---|---|---|
| Who the user is (email, name, avatar) | **Clerk** | We keep only the Clerk id, for foreign keys. |
| Teams, their members and roles | **Clerk Organizations** | Never copied. The active team comes from the session (`requireWorkspace()`); names are read per request (`lib/clerk/members.ts`). |
| Their plan (Free, Pro; a team's free or Team) | **Clerk Billing** | Never copied. `lib/entitlements.ts` turns `has()` into numbers each time: the plan picks `lib/plans.ts`'s limits, Pro features come from `has({ feature })` (plan 12). `npm run check:billing` keeps Clerk and `lib/plans.ts` in step. |
| Chats | Postgres `Chat` | Title, owner, selected image. |
| What the user asked | Postgres `Message` | One row per prompt or paid pill. |
| Images | Pixels in **Cloudinary**, one row each in `Asset` | Ids and sizes, never URLs. |
| Paid AI work | Postgres `Generation` | The queue *and* the ledger. |
| Monthly usage | Postgres `UsageMonth` | A counter, audited against the ledger. |

**Derived, never stored** (*derive cheap, store expensive*): the 1:1 / 4:5 / headline versions and download links
(signed URLs built per request), the assistant's reply ("Generating 2 ads · about 30 s", from its jobs' statuses),
the number of variations (count of the message's jobs), the sidebar thumbnail (the chat's first upload), version labels
("Edit of ad 1", from `parentId`), and which month a limit applied (the limit isn't stored at all).

## 2 · Diagram

```mermaid
erDiagram
  User ||--o{ Chat : owns
  User ||--o{ UsageMonth : "is counted in"
  Chat ||--o{ Message : contains
  Chat ||--o{ Asset : contains
  Chat ||--o{ Generation : contains
  Chat |o--o| Asset : "selectedAssetId (same chat)"
  Message ||--o{ Generation : "asks for (null for fill / upscale)"
  Message |o--o| Asset : "photoAssetId, sourceAssetId (same chat)"
  Generation }o--|| Asset : "sourceAssetId (same chat)"
  Generation ||--o| Asset : "makes (Asset.generationId)"
  Asset |o--o{ Asset : "parentId (edit tree)"
  UsageMonth ||--o{ Generation : "charged to (usageMonth)"

  User {
    text id PK "Clerk user id"
    timestamptz createdAt
    timestamptz deletedAt "tombstone, nullable"
  }
  Chat {
    uuid id PK
    text userId FK
    text title
    uuid selectedAssetId FK "nullable"
    timestamptz createdAt
    timestamptz updatedAt
  }
  Message {
    uuid id PK
    uuid chatId FK
    text userId FK
    MessageAction action
    text text "nullable, <= 500"
    uuid photoAssetId FK "nullable"
    uuid sourceAssetId FK "nullable"
    text idempotencyKey "unique per user"
    timestamptz createdAt
  }
  Asset {
    uuid id PK
    uuid chatId FK
    text userId FK
    AssetKind kind
    uuid parentId FK "nullable"
    uuid generationId FK "unique, nullable"
    text publicId UK
    text cloudinaryAssetId UK
    int width
    int height
    int bytes
    text format
    text headline "nullable, <= 80"
    timestamptz createdAt
  }
  Generation {
    uuid id PK "also generations/<id>"
    uuid chatId FK
    text userId FK
    uuid messageId FK "nullable"
    GenerationAction action
    uuid sourceAssetId FK
    GenerationStatus status
    int cost ">= 0"
    date usageMonth FK
    text idempotencyKey "unique per user"
    text providerTaskId "unique, nullable"
    text prompt "nullable, 1-4000 (plan 08)"
    text direction "nullable, key-v1 (plan 08)"
    text error "nullable, <= 300"
    timestamptz createdAt
    timestamptz startedAt
    timestamptz finishedAt
  }
  UsageMonth {
    text userId PK
    date month PK "first day, UTC"
    int used ">= 0"
  }
```

**Composite "same chat" foreign keys.** Every table under a chat carries `userId` and `chatId`, and its foreign
keys include both, so the database refuses a row that mixes users or chats:

- `Message`, `Asset`, `Generation`: `(chatId, userId) → Chat(id, userId)`; needs `UNIQUE (id, userId)` on Chat.
- `Chat(selectedAssetId, id) → Asset(id, chatId)`
- `Message(photoAssetId, chatId)` and `Message(sourceAssetId, chatId) → Asset(id, chatId)`
- `Generation(sourceAssetId, chatId) → Asset(id, chatId)`; needs `UNIQUE (id, chatId)` on Asset.
- `Generation(userId, usageMonth) → UsageMonth(userId, month)`

Postgres skips a composite foreign key when any of its columns is null (`MATCH SIMPLE`), which is what the nullable
ones need. Any of these Prisma can't express goes into the `--create-only` migration as SQL.

## 3 · Tables

All ids are uuid v7 (time-ordered, so new rows sit together in the index), except `User.id`.

### User

| Column | Type | Rule |
|---|---|---|
| `id` | text PK | The Clerk user id. |
| `createdAt` | timestamptz | `now()` |
| `deletedAt` | timestamptz, nullable | Set when Clerk reports the account deleted (§6). |

- Upserted inside the first write that needs it (creating the first chat). No webhook is needed to create it.
- Never holds email, name or plan.
- Every write refuses a user whose `deletedAt` is set.

### Workspace (plan 19)

| Column | Type | Rule |
|---|---|---|
| `id` | text PK | The Clerk user id (Personal) or organization id (team). CHECK `Workspace_id_matches_kind`: `user_…` is personal, `org_…` is team. |
| `kind` | enum `personal`, `team` | |
| `createdAt` | timestamptz | `now()` |
| `deletedAt` | timestamptz, nullable | Set with the person's tombstone (§6); every write and job start refuses it. |

- Inserted with the first write into it (`ensureCaller`), like `User`.
- Chat, Message, Asset, Generation and UsageMonth carry `workspaceId` (FK, `ON DELETE CASCADE`). The "same chat" keys
  are `(chatId, workspaceId) → Chat(id, workspaceId)`, so no row can sit in another workspace's chat.
- `UsageMonth` is keyed `(workspaceId, month)`: a team's members share one counter. Idempotency keys are unique per workspace.
- `userId` on Chat, Message, Asset and Generation is the author, `ON DELETE RESTRICT`: a person who wrote in a team is
  tombstoned, never deleted.

### Chat

| Column | Type | Rule |
|---|---|---|
| `id` | uuid PK | In the URL `/c/[chatId]`. Not a secret: ownership checks protect it. |
| `userId` | → User | |
| `title` | text | The first prompt, trimmed to about 60 characters at a word boundary. Set once. CHECK `char_length(title) BETWEEN 1 AND 80`. |
| `selectedAssetId` | → Asset (same chat), nullable | Presentation data, changes in place (invariant 6). |
| `createdAt`, `updatedAt` | timestamptz | `updatedAt` is bumped in the same transaction as every new message. |

- Created in the same transaction as the first message, never by just opening `/`.
- Index `(userId, updatedAt DESC)`: the sidebar.
- No rename and no single-chat delete in v1.

### Message (one user prompt or paid pill)

| Column | Type | Rule |
|---|---|---|
| `id` | uuid PK | |
| `chatId`, `userId` | → Chat(id, userId) | |
| `action` | enum `MessageAction`: `generate`, `edit`, `background`, `remove` | Each paid pill is a message too. |
| `text` | text, nullable | CHECK `text IS NULL OR char_length(text) BETWEEN 1 AND 500`; CHECK `action NOT IN ('generate','edit') OR text IS NOT NULL`. |
| `photoAssetId` | → Asset (same chat), nullable | The product photo sent with this prompt. |
| `sourceAssetId` | → Asset (same chat), nullable | The ad this one edits. CHECK `(action = 'generate') = (sourceAssetId IS NULL)`. |
| `idempotencyKey` | text | A uuid the browser makes per press of Send. `UNIQUE (userId, idempotencyKey)`. |
| `createdAt` | timestamptz | |

- Only the user's turns are stored. The assistant's reply is derived from this message's Generation rows. If a language model arrives later, a `role` column is a small migration.
- Index `(chatId, createdAt)`: a chat's messages, oldest first.

### Asset (one image in Cloudinary)

| Column | Type | Rule |
|---|---|---|
| `id` | uuid PK | |
| `chatId`, `userId` | → Chat(id, userId) | Photos belong to the chat they were sent in. There's no library across chats (no gallery in v1). |
| `kind` | enum `AssetKind`: `upload`, `result` | |
| `parentId` | → Asset, nullable | The image this one was made from. |
| `generationId` | → Generation, unique, nullable | The job that made it. |
| `publicId` | text, unique | Results: `generations/<generationId>` (invariant 8). |
| `cloudinaryAssetId` | text, unique | Cloudinary's `asset_id`; Image Generation references photos by it. |
| `width`, `height`, `bytes` | int | From Cloudinary's confirmed response. CHECK all `> 0`. |
| `format` | text | CHECK `kind = 'result' OR (format IN ('jpg','png','webp') AND bytes <= 10485760)`. |
| `headline` | text, nullable | CHECK `kind = 'result' OR headline IS NULL`; `char_length(headline) <= 80`. Changes in place. Drawn on every format as a signed Cloudinary text layer, never stored as pixels (plan 10). |
| `createdAt` | timestamptz | |

- CHECK `(kind = 'upload') = (parentId IS NULL)` and `(kind = 'upload') = (generationId IS NULL)`.
- **Pixels are immutable** (invariant 6): no code updates `publicId`, `cloudinaryAssetId` or the size columns. An edit is a new row whose `parentId` is the edited image.
- **No URLs stored.** Every image is `authenticated` with strict transformations, so the server signs URLs when it renders a page (a local hash, cheap). A stored signed URL would be a long-lived credential.
- `UNIQUE (id, chatId)` exists for the "same chat" foreign keys.
- Fill and upscale results are child Assets of the ad they extend (`parentId` = the ad). They are that ad's 16:9 and HD renditions, not new ads in the conversation.

### Generation (one paid AI job → at most one image)

| Column | Type | Rule |
|---|---|---|
| `id` | uuid PK | Also the Cloudinary public id `generations/<id>`. |
| `chatId`, `userId` | → Chat(id, userId) | |
| `messageId` | → Message, nullable | CHECK `(action IN ('fill','upscale')) = (messageId IS NULL)`. |
| `action` | enum `GenerationAction`: `generate`, `edit`, `background`, `remove`, `fill`, `upscale` | |
| `sourceAssetId` | → Asset (same chat) | The image it works from. Always required. |
| `status` | enum `GenerationStatus`: `queued`, `running`, `succeeded`, `failed` | Forward only, by compare-and-set (invariant 4). |
| `cost` | int | CHECK `cost >= 0`. What was charged, so a refund returns exactly that. |
| `usageMonth` | date | The month the charge went to. A refund goes back to this month. |
| `idempotencyKey` | text | `<message key>:<n>` for message jobs; the browser's key for fill and upscale. `UNIQUE (userId, idempotencyKey)`. |
| `providerTaskId` | text, unique, nullable | Cloudinary's async task id. |
| `prompt` | text, nullable | The exact text sent to the image model, written in the transaction that queues the job and sent unchanged (plan 08). CHECK `char_length(prompt) BETWEEN 1 AND 4000`. NULL only for jobs made before plan 08. Never updated. For Edit it is the full `image_to_image` prompt; for Background and Remove it is the effect string put in the signed URL, e.g. `gen_remove:prompt_the cup;remove-shadow_true` (plan 09). For a 16:9 fill it is the whole transformation, `b_gen_fill,c_pad,g_center,w_1920,h_1080` (`fill-v1`, plan 10). |
| `direction` | text, nullable | The creative direction's key, e.g. `studio-v1` (`lib/actions/ad-direction.ts`); the headline plan reads its clear space (top or left) from it. CHECK `direction ~ '^[a-z]+(-[a-z]+)*-v[0-9]+$'`; CHECK `direction IS NULL OR prompt IS NOT NULL`. Keys are versioned and never reused. An edit (Edit, Background, Remove) copies its source ad's direction, so every version keeps its ad's headline space (plan 09). |
| `error` | text, nullable | Short reason. CHECK `(status = 'failed') = (error IS NOT NULL)`; `char_length(error) <= 300`. Details go to the server log, not here. |
| `createdAt`, `startedAt`, `finishedAt` | timestamptz | CHECK `(status IN ('succeeded','failed')) = (finishedAt IS NOT NULL)`; CHECK `status <> 'queued' OR startedAt IS NULL`. |

Indexes:

- `(messageId)`: the per-message poll every 2 s.
- Partial `(createdAt) WHERE status = ANY (ARRAY['queued'::"GenerationStatus", 'running'::"GenerationStatus"])`: the sweeper reads only live jobs.
- **Partial unique** `(sourceAssetId, action) WHERE action = ANY (ARRAY['fill'::"GenerationAction", 'upscale'::"GenerationAction"]) AND status = ANY (ARRAY['queued'::"GenerationStatus", 'running'::"GenerationStatus", 'succeeded'::"GenerationStatus"])`. One live or finished fill or upscale per image (invariant 7). A failed one drops out of the index, so it can be tried again.

A succeeded job always has its result Asset. Both are written in the same transaction, because a CHECK can't look across tables.

### UsageMonth (the counter)

| Column | Type | Rule |
|---|---|---|
| `userId` | → User | PK with `month`. |
| `month` | date | First day of the UTC calendar month. CHECK `month = date_trunc('month', month)::date`. |
| `used` | int | CHECK `used >= 0`. |

- **The limit isn't stored.** Each charge passes the limit from `lib/entitlements.ts`, so Clerk stays the only place plans live. An upgrade counts on the next click. A downgrade with `used` above the new limit only blocks further charges.
- **The charge (plan 12)** is `charge()` in `lib/data/usage.ts`: `updateMany … where used <= limit - cost`, one UPDATE. Generate and Edit charge right after their Message (whose key stops a repeat first) and before the jobs; the 16:9 fill charges after its Generation insert (so a P2002 on the one-fill index rolls the charge back). `npm run check:credits` proves the edge, repeats, five-at-once races and refunds.
- **Invariant checked by `npm run audit:credits`:** for every row, `used = SUM(cost)` over that user's Generations with this `usageMonth` and `status <> 'failed'`.

## 4 · How the rules hold: the main flows

`[tx]` is a transaction and `[net]` is a network call. They never overlap (invariant 5).

**Send a prompt** (new chat or follow-up)

1. `[net]` The browser uploads the photo to Cloudinary with params the server chose and signed.
2. `[net]` The server confirms the file with the Admin API (format, bytes, `asset_id`) and validates the result with zod.
3. `[tx]` Upsert User (refuse if `deletedAt`) → create Chat if new (title from the prompt) → create the upload Asset → create the Message with its key → create N queued Generations (`cost` 1, `usageMonth` = this UTC month, keys `<key>:<n>`, each with its `direction` and full `prompt`, plan 08) → `INSERT … ON CONFLICT DO NOTHING` the UsageMonth row → the conditional charge:
   ```sql
   UPDATE "UsageMonth" SET used = used + $n
   WHERE "userId" = $user AND month = $month AND used + $n <= $limit
   ```
   0 rows means over the limit: roll back everything and say so. Bump `Chat.updatedAt`.
4. A repeat (double click, retry, refresh) hits P2002 on `Message (userId, idempotencyKey)`. Roll back, find the message **by userId and key**, and return it. Nothing is charged. Scoping the key by user means one user's key can never return another user's message.

**Run a job** (in `after()`, once step 3 has committed)

1. `[tx]` `updateMany` queued → running, set `startedAt`. 0 rows: someone else has it, so stop.
2. `[net]` Start Cloudinary `image_to_image` at `generations/<id>`. This call is never re-sent (a repeat bills again).
3. `[tx]` Save `providerTaskId`.
4. `[net]` Check every 2 s until the 90 s deadline, rename the result to `authenticated`, and read its size.
5. `[tx]` `updateMany` running → succeeded, set `finishedAt` → create the result Asset (`parentId` = source, `generationId`) → auto-select by compare-and-set: `UPDATE Chat SET selectedAssetId = new WHERE id = $chat AND (selectedAssetId = $source OR selectedAssetId IS NULL)`. If the user picked another ad meanwhile, their choice wins.

**Fail and refund:** `[tx]` `updateMany` (queued or running) → failed with `error` and `finishedAt`. If it changed 1 row, `UPDATE UsageMonth SET used = used - cost WHERE userId = $user AND month = usageMonth`, in the same transaction. A job that fails after midnight refunds the month it was charged.

**16:9 fill or HD upscale:** `[tx]` create a Generation (`messageId` null, the browser's key) and charge 1. A P2002 on the partial unique index means one already exists: return it and charge nothing. The result becomes a child Asset of the ad. Its status shows in the preview, not as a chat line.

**Free actions:** a headline is `UPDATE Asset SET headline … WHERE id AND userId AND kind = 'result'`. Selecting an ad is `UPDATE Chat SET selectedAssetId …`, and the composite foreign key refuses an image from another chat. Crops and downloads are signed URLs. None of these touch credits.

**Reads:** sidebar `Chat WHERE userId ORDER BY updatedAt DESC`; a chat by `id AND userId` (otherwise 404); usage from this month's UsageMonth row (0 if missing); the poll reads `Generation WHERE messageId AND userId`. Free lists and opens chats active in the last `FREE_HISTORY_DAYS` (30); `full_history` lifts the filter (plan 12). An older chat shows a notice, not a 404; nothing is deleted for Free users.

## 5 · Versions

Edits form a **tree**, recorded only by `Asset.parentId`. Two edits of the same ad are siblings, so a stored "v2"
would be ambiguous. Labels like "Edit of ad 1" come from the parent, one hop away. A whole lineage is a recursive
query (rare). Cloudinary files are never overwritten (`overwrite: false`), so "version" never means Cloudinary's version number.

## 6 · Deleting an account

Our own **Delete account** button (`/profile/settings`, plan 13) runs a tombstone-then-purge through
`lib/account/delete.ts`. It replaced the planned `user.deleted` webhook: purging before the Clerk user is deleted means
a failure leaves the user signed in and able to press Delete again, and it needs no public route or signing secret.
Clerk's own delete section is hidden. Deletions made in the Clerk Dashboard are not caught yet (a webhook follow-up).

Plan 19: what is deleted is the person's **Personal workspace**. Their `User` row stays as a tombstone, so chats they
wrote in teams stay with the team (shown as "Former member"). Deleting a team is not built yet (Clerk's admin delete is off).

0. Refused while the user is on Pro (Clerk doesn't document what deleting a paying user does to the subscription), and
   while they are the only admin of a team (Clerk Backend API; a team with no admin can't manage members or billing).
1. `[tx]` Refuse if any Personal Generation is queued or running; otherwise upsert the User and Personal Workspace rows and set both `deletedAt`. From now
   on, writes and job starts refuse this user. A job committed at the same moment never starts: `claim()` refuses a
   tombstoned user.
2. `[net]` Delete their Cloudinary files: the prefix `users/<id>/uploads/` (also photos never sent), then every
   `Asset.publicId` and `generations/<id>` for every Generation, including failed ones, as both `authenticated`
   and `upload` (a result whose rename failed is still `upload`). Deleting is idempotent.
3. `[tx]` Delete the Personal Workspace row (only if tombstoned). Foreign keys cascade from it to Chat, UsageMonth, Message, Asset and Generation. The User row stays.
4. `[net]` Delete the Clerk user; a 404 counts as done. The browser then leaves for sign-up.

A crash after any step leaves a state the next press finishes; `npm run check:delete` proves it with a throwaway Clerk user.

Foreign keys between rows of the same chat use `NO ACTION`, which Postgres checks at the end of the statement, so one
cascading delete removes everything. Assets are never deleted one by one.

## 7 · Decisions and trade-offs

| Decision | Rejected | Why |
|---|---|---|
| Message holds prompts only | user + assistant rows | No language model: the reply is derived, so it can't drift. |
| One Asset table with `kind` | ProductPhoto + Ad tables | Any image can be an edit's source; one `parentId` foreign key covers both kinds. |
| Chat created with the first prompt | on opening `/` | No empty chats. |
| Title from the first prompt | "Untitled" + rename | No rename UI in v1. |
| `userId` on every row + composite foreign keys | owner reached through Chat | Ownership filters are one column, and the database refuses mismatches. |
| Every paid pill is a Message | typed prompts only | History shows every paid step, and status text has a place to hang. |
| Photos belong to their chat | a user-wide library | No gallery in v1; "same chat" keys stay strict. |
| Store ids, sign URLs on read | stored URLs | A signed URL is a credential, and formats are derived. |
| Fill and upscale hang off the ad | a chat Message | They are renditions of the ad, not new ads. |
| Task id + short error | raw provider JSON | Keep only validated data in the ledger. |
| Versions as a `parentId` tree | version number or a version table | Branches make numbers ambiguous. |
| Auto-select by compare-and-set | always or never | A slow job never overrides the user's later pick. |
| Monthly counter row | SUM of the ledger under a lock | One-row conditional update; drift caught by the audit. |
| Limit passed in at charge time | stored on the row | Clerk owns plans. |
| Key on Message, derived per job | key on Generation only | A repeat fails before anything is written twice. |
| Refund to the charged month | refund to the current month | Months always balance. |
| Our own Delete button, purge first (plan 13) | `user.deleted` webhook | A failure leaves the user signed in to finish it; no public route or secret. Dashboard deletions wait for a webhook. |
| Tombstone, then purge | delete now, files best effort | No orphaned paid files after a crash or a running job. |

## 8 · Open questions for the database plan

- **Orphaned uploads:** a photo uploaded but never sent has no Asset row. Proposal: uploads go to a per-user path, and the sweeper deletes ones older than 24 h that have no row. This also lets account deletion clear them by prefix. Decide the path in the upload plan.
- **Prisma composite relations** that mix a required column (`Chat.id`) with an optional one (`selectedAssetId`) may not validate. If not, declare those foreign keys in SQL in the `--create-only` migration and prove them with a test that inserts a mismatched row.
- **Webhook endpoint:** `proxy.ts` must allow it without a session, it must be verified by signature, and local testing needs Clerk CLI forwarding. It's the one route handler that can't start with `requireUserId()`, so `check:auth` needs an explicit, documented exception.
- **Upscale cost:** AGENTS.md lists Generate, Edit, Background, Remove and 16:9 fill at 1. Confirm the HD upscale price when that plan is written.
