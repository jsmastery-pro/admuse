-- Plan 19 · Teams. Who owns the data moves from the person (`userId`) to a workspace: a
-- person's Personal space (id = Clerk user id) or a team (id = Clerk organization id).
-- `userId` stays on chats, messages, assets and generations and now means only who did it.
--
-- Data outlives code, so the owner changes in three moves, all in this one transaction
-- (Postgres DDL is transactional: if the backfill fails, nothing changes):
--   1. expand   — add the Workspace table and nullable workspaceId columns;
--   2. backfill — one Personal workspace per existing user; every row's workspace = its user;
--   3. contract — NOT NULL, swap the foreign keys and unique keys from userId to workspaceId.

-- 1 · Expand ------------------------------------------------------------------------------

CREATE TYPE "WorkspaceKind" AS ENUM ('personal', 'team');

CREATE TABLE "Workspace" (
    "id" TEXT NOT NULL,
    "kind" "WorkspaceKind" NOT NULL,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deletedAt" TIMESTAMPTZ,

    CONSTRAINT "Workspace_pkey" PRIMARY KEY ("id")
);

-- A Personal workspace is named after a Clerk user, a team after a Clerk organization.
ALTER TABLE "Workspace" ADD CONSTRAINT "Workspace_id_matches_kind"
  CHECK (("kind" = 'personal' AND "id" LIKE 'user\_%') OR ("kind" = 'team' AND "id" LIKE 'org\_%'));

ALTER TABLE "Chat" ADD COLUMN "workspaceId" TEXT;
ALTER TABLE "Message" ADD COLUMN "workspaceId" TEXT;
ALTER TABLE "Asset" ADD COLUMN "workspaceId" TEXT;
ALTER TABLE "Generation" ADD COLUMN "workspaceId" TEXT;
ALTER TABLE "UsageMonth" ADD COLUMN "workspaceId" TEXT;

-- 2 · Backfill: everything that exists today is its author's Personal data ----------------

INSERT INTO "Workspace" ("id", "kind", "createdAt", "deletedAt")
SELECT "id", 'personal', "createdAt", "deletedAt" FROM "User";

UPDATE "Chat" SET "workspaceId" = "userId";
UPDATE "Message" SET "workspaceId" = "userId";
UPDATE "Asset" SET "workspaceId" = "userId";
UPDATE "Generation" SET "workspaceId" = "userId";
UPDATE "UsageMonth" SET "workspaceId" = "userId";

-- 3 · Contract ----------------------------------------------------------------------------

ALTER TABLE "Chat" ALTER COLUMN "workspaceId" SET NOT NULL;
ALTER TABLE "Message" ALTER COLUMN "workspaceId" SET NOT NULL;
ALTER TABLE "Asset" ALTER COLUMN "workspaceId" SET NOT NULL;
ALTER TABLE "Generation" ALTER COLUMN "workspaceId" SET NOT NULL;
ALTER TABLE "UsageMonth" ALTER COLUMN "workspaceId" SET NOT NULL;

-- Old keys, all built on userId.
ALTER TABLE "Asset" DROP CONSTRAINT "Asset_chatId_userId_fkey";
ALTER TABLE "Asset" DROP CONSTRAINT "Asset_userId_fkey";
ALTER TABLE "Chat" DROP CONSTRAINT "Chat_userId_fkey";
ALTER TABLE "Generation" DROP CONSTRAINT "Generation_chatId_userId_fkey";
ALTER TABLE "Generation" DROP CONSTRAINT "Generation_userId_fkey";
ALTER TABLE "Generation" DROP CONSTRAINT "Generation_userId_usageMonth_fkey";
ALTER TABLE "Message" DROP CONSTRAINT "Message_chatId_userId_fkey";
ALTER TABLE "Message" DROP CONSTRAINT "Message_userId_fkey";
ALTER TABLE "UsageMonth" DROP CONSTRAINT "UsageMonth_userId_fkey";
DROP INDEX "Chat_id_userId_key";
DROP INDEX "Chat_userId_updatedAt_idx";
DROP INDEX "Generation_userId_idempotencyKey_key";
DROP INDEX "Message_userId_idempotencyKey_key";

-- The monthly counter belongs to the workspace: a team's members share one row a month.
ALTER TABLE "UsageMonth" DROP CONSTRAINT "UsageMonth_pkey",
DROP COLUMN "userId",
ADD CONSTRAINT "UsageMonth_pkey" PRIMARY KEY ("workspaceId", "month");

-- New keys. The composite (chatId, workspaceId) keys make a row in another workspace's chat
-- impossible (invariant 1, enforced by the database).
CREATE INDEX "Chat_workspaceId_updatedAt_idx" ON "Chat"("workspaceId", "updatedAt" DESC);
CREATE UNIQUE INDEX "Chat_id_workspaceId_key" ON "Chat"("id", "workspaceId");
CREATE UNIQUE INDEX "Generation_workspaceId_idempotencyKey_key" ON "Generation"("workspaceId", "idempotencyKey");
CREATE UNIQUE INDEX "Message_workspaceId_idempotencyKey_key" ON "Message"("workspaceId", "idempotencyKey");

ALTER TABLE "Chat" ADD CONSTRAINT "Chat_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Message" ADD CONSTRAINT "Message_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Asset" ADD CONSTRAINT "Asset_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Generation" ADD CONSTRAINT "Generation_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "UsageMonth" ADD CONSTRAINT "UsageMonth_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "Message" ADD CONSTRAINT "Message_chatId_workspaceId_fkey" FOREIGN KEY ("chatId", "workspaceId") REFERENCES "Chat"("id", "workspaceId") ON DELETE NO ACTION ON UPDATE NO ACTION;
ALTER TABLE "Asset" ADD CONSTRAINT "Asset_chatId_workspaceId_fkey" FOREIGN KEY ("chatId", "workspaceId") REFERENCES "Chat"("id", "workspaceId") ON DELETE NO ACTION ON UPDATE NO ACTION;
ALTER TABLE "Generation" ADD CONSTRAINT "Generation_chatId_workspaceId_fkey" FOREIGN KEY ("chatId", "workspaceId") REFERENCES "Chat"("id", "workspaceId") ON DELETE NO ACTION ON UPDATE NO ACTION;
ALTER TABLE "Generation" ADD CONSTRAINT "Generation_workspaceId_usageMonth_fkey" FOREIGN KEY ("workspaceId", "usageMonth") REFERENCES "UsageMonth"("workspaceId", "month") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- Authors: a person who wrote in a team is tombstoned, never deleted, so RESTRICT.
ALTER TABLE "Chat" ADD CONSTRAINT "Chat_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Message" ADD CONSTRAINT "Message_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Asset" ADD CONSTRAINT "Asset_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Generation" ADD CONSTRAINT "Generation_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
