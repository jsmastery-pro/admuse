/**
 * GET /api/ads/<adId>/download?format=4x5 (plan 10): download one format of one ad, with
 * its headline, as `<chat title>-ad-<n>[-v<k>]-<format>.jpg`.
 *
 * Why a route and not a signed link in the page: the file's name depends on the whole
 * chat, which the status poll doesn't load; here it is worked out on click. The answer is
 * a 302 to a signed Cloudinary URL that sends `Content-Disposition: attachment`.
 * Scoped by the caller's workspace (plan 19): not in it, missing, unfinished, a malformed id and a
 * 16:9 that hasn't been extended all get the same 404 (invariant 1).
 */
import { z } from "zod";
import { getEntitlements, requireWorkspace } from "@/lib/auth";
import { getDownload } from "@/lib/data/downloads";

const Format = z.enum(["1x1", "4x5", "16x9"]).transform((value) => value.replace("x", ":") as "1:1" | "4:5" | "16:9");

const notFound = () => Response.json({ error: "Not found" }, { status: 404, headers: { "Cache-Control": "no-store" } });

export async function GET(request: Request, context: RouteContext<"/api/ads/[adId]/download">) {
  const { workspaceId } = await requireWorkspace();
  const { adId } = await context.params;
  const format = Format.safeParse(new URL(request.url).searchParams.get("format"));
  if (!format.success) return notFound();

  // HD (full resolution) only with the workspace plan's `hd_download` (Pro or Team), read from the session on every request (plan 12).
  const { hdDownload } = await getEntitlements();
  const target = await getDownload(workspaceId, adId, format.data, hdDownload);
  if (!target) return notFound();
  // The signed URL is a credential for this one file: never cache the redirect.
  return new Response(null, { status: 302, headers: { Location: target, "Cache-Control": "private, no-store" } });
}
