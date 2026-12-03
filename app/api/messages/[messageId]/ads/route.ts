/**
 * GET /api/messages/<messageId>/ads: the ads of one message, for the studio's status
 * poll (plan 07). The browser asks every 2 s while one of them is waiting or generating.
 *
 * Narrow on purpose: one message, one indexed query (`Generation(messageId)`), no
 * sidebar or header re-render. Scoped by the caller's workspace: another workspace's message,
 * a missing one and a malformed id all get the same 404 (invariant 1).
 * Image URLs in the answer are signed per request, like the page's.
 */
import { requireWorkspace } from "@/lib/auth";
import { getMessageAds } from "@/lib/data/chats";

export async function GET(_request: Request, context: RouteContext<"/api/messages/[messageId]/ads">) {
  const { workspaceId } = await requireWorkspace();
  const { messageId } = await context.params;

  const ads = await getMessageAds(workspaceId, messageId);
  if (!ads) return Response.json({ error: "Not found" }, { status: 404, headers: { "Cache-Control": "no-store" } });
  return Response.json({ ads }, { headers: { "Cache-Control": "private, no-store" } });
}
