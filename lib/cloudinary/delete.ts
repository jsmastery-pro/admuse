/**
 * Delete a workspace's files (plan 13, account deletion: the person's Personal workspace). Every call is safe to repeat:
 * deleting what's already gone answers "not_found" for that id, not an error, so a
 * retry after a crash finishes the job (data-model §6).
 */
import { z } from "zod";
import { resultPublicId } from "./generation";
import { sdk, withTimeout } from "./client";
import { uploadFolder } from "./uploads";

const DELETE_TIMEOUT_MS = 20_000;
/** The Admin API takes up to 100 public ids per delete. */
const BATCH = 100;
/** `delete_resources_by_prefix` removes up to 1000 per call and says `partial` if more remain. */
const MAX_PREFIX_ROUNDS = 20;

const DeleteAnswer = z.object({ deleted: z.record(z.string(), z.string()), partial: z.boolean().optional() });

/**
 * Remove everything stored for this workspace (plan 19):
 * - its uploads folder (`uploadFolder`), by prefix (also photos never sent);
 * - every result, at `generations/<generationId>` (`publicIds` from our rows), both as
 *   `authenticated` and as `upload`: a result whose rename failed is still public `upload`.
 * Throws if Cloudinary fails or times out; nothing in our database has changed by then.
 */
export async function deleteWorkspaceFiles(workspaceId: string, generationIds: string[], assetPublicIds: string[]): Promise<number> {
  let deleted = 0;
  const prefix = `${uploadFolder(workspaceId)}/`;
  for (let round = 0; round < MAX_PREFIX_ROUNDS; round++) {
    const answer = DeleteAnswer.parse(
      await withTimeout(
        sdk().api.delete_resources_by_prefix(prefix, { type: "authenticated", resource_type: "image" }),
        DELETE_TIMEOUT_MS,
        "Admin API delete by prefix",
      ),
    );
    deleted += countDeleted(answer.deleted);
    if (!answer.partial) break;
  }

  // Results only: uploads went with the prefix above.
  const ids = [...new Set([...generationIds.map(resultPublicId), ...assetPublicIds.filter((id) => !id.startsWith(prefix))])];
  for (let at = 0; at < ids.length; at += BATCH) {
    const batch = ids.slice(at, at + BATCH);
    for (const type of ["authenticated", "upload"] as const) {
      const answer = DeleteAnswer.parse(
        await withTimeout(
          sdk().api.delete_resources(batch, { type, resource_type: "image" }),
          DELETE_TIMEOUT_MS,
          `Admin API delete (${type})`,
        ),
      );
      deleted += countDeleted(answer.deleted);
    }
  }
  return deleted;
}

function countDeleted(answer: Record<string, string>): number {
  return Object.values(answer).filter((status) => status === "deleted").length;
}
