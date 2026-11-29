-- AlterTable
ALTER TABLE "Generation" ADD COLUMN     "direction" TEXT,
ADD COLUMN     "prompt" TEXT;

-- Plan 08: the exact prompt and direction key, saved with each job before it is sent.
-- Nullable without defaults: Postgres changes only its catalog, no table rewrite. Old rows stay NULL.
-- 4000 = PROMPT_MAX and the key pattern = DIRECTION_KEY in lib/actions/ad-direction.ts.
ALTER TABLE "Generation" ADD CONSTRAINT "Generation_prompt_length" CHECK ("prompt" IS NULL OR char_length("prompt") BETWEEN 1 AND 4000);
ALTER TABLE "Generation" ADD CONSTRAINT "Generation_direction_key" CHECK ("direction" IS NULL OR "direction" ~ '^[a-z]+(-[a-z]+)*-v[0-9]+$');
ALTER TABLE "Generation" ADD CONSTRAINT "Generation_direction_needs_prompt" CHECK ("direction" IS NULL OR "prompt" IS NOT NULL);
