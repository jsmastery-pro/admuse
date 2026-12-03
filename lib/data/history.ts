/**
 * The month-by-month history on Plan & Billing (plan 13): generations used (UsageMonth)
 * and chats started (Chat.createdAt), per UTC calendar month, newest first.
 * Read only, scoped by one workspace (invariant 1): Plan & Billing passes the person's
 * Personal workspace (its id is their user id, plan 19). No limit column: we don't store
 * which plan a past month was on.
 */
import { prisma } from "@/lib/prisma";

export type MonthRow = { month: Date; used: number; chats: number };

export async function monthlyHistory(workspaceId: string, months = 12): Promise<MonthRow[]> {
  // A full outer join: a month can have usage and no new chat (edits on an old chat),
  // or a chat and no usage (sample data). Tagged template only (AGENTS.md rules).
  return prisma.$queryRaw<MonthRow[]>`
    WITH chat_months AS (
      SELECT date_trunc('month', "createdAt" AT TIME ZONE 'UTC')::date AS month, count(*)::int AS chats
      FROM "Chat"
      WHERE "workspaceId" = ${workspaceId}
      GROUP BY 1
    ),
    usage_months AS (
      SELECT month, used FROM "UsageMonth" WHERE "workspaceId" = ${workspaceId}
    )
    SELECT coalesce(u.month, c.month) AS month,
           coalesce(u.used, 0)::int AS used,
           coalesce(c.chats, 0)::int AS chats
    FROM usage_months u
    FULL OUTER JOIN chat_months c ON c.month = u.month
    ORDER BY 1 DESC
    LIMIT ${months}`;
}
