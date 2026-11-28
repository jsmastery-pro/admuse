import { z } from "zod";
import { startUpload } from "@/app/(app)/(studio)/actions";

/** What we keep from Cloudinary's upload answer (invariant 9). The server re-checks everything on Generate. */
const UploadAnswer = z.object({ public_id: z.string(), type: z.literal("authenticated") });

/** Invariant 10: a 10 MB photo on a slow line, but never forever. */
const UPLOAD_TIMEOUT_MS = 60_000;

/**
 * Upload one photo straight from the browser to Cloudinary (plan 06): the server signs
 * where it goes and how, the browser only adds the file. Returns the public id it was
 * stored under, or throws. Not retried automatically; the user presses Replace.
 */
export async function uploadPhoto(file: File): Promise<string> {
  const { url, fields } = await startUpload();

  const body = new FormData();
  for (const [name, value] of Object.entries(fields)) body.append(name, value);
  body.append("file", file);

  const response = await fetch(url, { method: "POST", body, signal: AbortSignal.timeout(UPLOAD_TIMEOUT_MS) });
  const answer = UploadAnswer.safeParse(await response.json().catch(() => null));
  if (!response.ok || !answer.success || answer.data.public_id !== fields.public_id) {
    throw new Error(`Cloudinary refused the upload (HTTP ${response.status}).`);
  }
  return answer.data.public_id;
}
