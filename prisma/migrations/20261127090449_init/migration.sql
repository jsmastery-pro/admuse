-- CreateEnum
CREATE TYPE "MessageAction" AS ENUM ('generate', 'edit', 'background', 'remove');

-- CreateEnum
CREATE TYPE "AssetKind" AS ENUM ('upload', 'result');

-- CreateEnum
CREATE TYPE "GenerationAction" AS ENUM ('generate', 'edit', 'background', 'remove', 'fill', 'upscale');

-- CreateEnum
CREATE TYPE "GenerationStatus" AS ENUM ('queued', 'running', 'succeeded', 'failed');

-- CreateTable
CREATE TABLE "User" (
    "id" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deletedAt" TIMESTAMPTZ,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Chat" (
    "id" UUID NOT NULL,
    "userId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "selectedAssetId" UUID,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Chat_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Message" (
    "id" UUID NOT NULL,
    "chatId" UUID NOT NULL,
    "userId" TEXT NOT NULL,
    "action" "MessageAction" NOT NULL,
    "text" TEXT,
    "photoAssetId" UUID,
    "sourceAssetId" UUID,
    "idempotencyKey" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Message_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Asset" (
    "id" UUID NOT NULL,
    "chatId" UUID NOT NULL,
    "userId" TEXT NOT NULL,
    "kind" "AssetKind" NOT NULL,
    "parentId" UUID,
    "generationId" UUID,
    "publicId" TEXT NOT NULL,
    "cloudinaryAssetId" TEXT NOT NULL,
    "width" INTEGER NOT NULL,
    "height" INTEGER NOT NULL,
    "bytes" INTEGER NOT NULL,
    "format" TEXT NOT NULL,
    "headline" TEXT,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Asset_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Generation" (
    "id" UUID NOT NULL,
    "chatId" UUID NOT NULL,
    "userId" TEXT NOT NULL,
    "messageId" UUID,
    "action" "GenerationAction" NOT NULL,
    "sourceAssetId" UUID NOT NULL,
    "status" "GenerationStatus" NOT NULL DEFAULT 'queued',
    "cost" INTEGER NOT NULL,
    "usageMonth" DATE NOT NULL,
    "idempotencyKey" TEXT NOT NULL,
    "providerTaskId" TEXT,
    "error" TEXT,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "startedAt" TIMESTAMPTZ,
    "finishedAt" TIMESTAMPTZ,

    CONSTRAINT "Generation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "UsageMonth" (
    "userId" TEXT NOT NULL,
    "month" DATE NOT NULL,
    "used" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "UsageMonth_pkey" PRIMARY KEY ("userId","month")
);

-- CreateIndex
CREATE INDEX "Chat_userId_updatedAt_idx" ON "Chat"("userId", "updatedAt" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "Chat_id_userId_key" ON "Chat"("id", "userId");

-- CreateIndex
CREATE INDEX "Message_chatId_createdAt_idx" ON "Message"("chatId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "Message_userId_idempotencyKey_key" ON "Message"("userId", "idempotencyKey");

-- CreateIndex
CREATE UNIQUE INDEX "Asset_generationId_key" ON "Asset"("generationId");

-- CreateIndex
CREATE UNIQUE INDEX "Asset_publicId_key" ON "Asset"("publicId");

-- CreateIndex
CREATE UNIQUE INDEX "Asset_cloudinaryAssetId_key" ON "Asset"("cloudinaryAssetId");

-- CreateIndex
CREATE UNIQUE INDEX "Asset_id_chatId_key" ON "Asset"("id", "chatId");

-- CreateIndex
CREATE UNIQUE INDEX "Generation_providerTaskId_key" ON "Generation"("providerTaskId");

-- CreateIndex
CREATE INDEX "Generation_messageId_idx" ON "Generation"("messageId");

-- CreateIndex
CREATE INDEX "Generation_live_createdAt_idx" ON "Generation"("createdAt") WHERE (status = ANY (ARRAY['queued'::"GenerationStatus", 'running'::"GenerationStatus"]));

-- CreateIndex
CREATE UNIQUE INDEX "Generation_userId_idempotencyKey_key" ON "Generation"("userId", "idempotencyKey");

-- CreateIndex
CREATE UNIQUE INDEX "Generation_one_rendition_key" ON "Generation"("sourceAssetId", "action") WHERE (action = ANY (ARRAY['fill'::"GenerationAction", 'upscale'::"GenerationAction"]) AND status = ANY (ARRAY['queued'::"GenerationStatus", 'running'::"GenerationStatus", 'succeeded'::"GenerationStatus"]));

-- AddForeignKey
ALTER TABLE "Chat" ADD CONSTRAINT "Chat_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Chat" ADD CONSTRAINT "Chat_selectedAssetId_id_fkey" FOREIGN KEY ("selectedAssetId", "id") REFERENCES "Asset"("id", "chatId") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "Message" ADD CONSTRAINT "Message_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Message" ADD CONSTRAINT "Message_chatId_userId_fkey" FOREIGN KEY ("chatId", "userId") REFERENCES "Chat"("id", "userId") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "Message" ADD CONSTRAINT "Message_photoAssetId_chatId_fkey" FOREIGN KEY ("photoAssetId", "chatId") REFERENCES "Asset"("id", "chatId") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "Message" ADD CONSTRAINT "Message_sourceAssetId_chatId_fkey" FOREIGN KEY ("sourceAssetId", "chatId") REFERENCES "Asset"("id", "chatId") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "Asset" ADD CONSTRAINT "Asset_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Asset" ADD CONSTRAINT "Asset_chatId_userId_fkey" FOREIGN KEY ("chatId", "userId") REFERENCES "Chat"("id", "userId") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "Asset" ADD CONSTRAINT "Asset_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "Asset"("id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "Asset" ADD CONSTRAINT "Asset_generationId_fkey" FOREIGN KEY ("generationId") REFERENCES "Generation"("id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "Generation" ADD CONSTRAINT "Generation_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Generation" ADD CONSTRAINT "Generation_chatId_userId_fkey" FOREIGN KEY ("chatId", "userId") REFERENCES "Chat"("id", "userId") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "Generation" ADD CONSTRAINT "Generation_messageId_fkey" FOREIGN KEY ("messageId") REFERENCES "Message"("id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "Generation" ADD CONSTRAINT "Generation_sourceAssetId_chatId_fkey" FOREIGN KEY ("sourceAssetId", "chatId") REFERENCES "Asset"("id", "chatId") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "Generation" ADD CONSTRAINT "Generation_userId_usageMonth_fkey" FOREIGN KEY ("userId", "usageMonth") REFERENCES "UsageMonth"("userId", "month") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "UsageMonth" ADD CONSTRAINT "UsageMonth_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- CHECK constraints (docs/data-model.md). Prisma cannot express these, so they are added by hand.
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
