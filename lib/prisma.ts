/**
 * The one Prisma client. Only `lib/data/`, `lib/jobs/` (status changes) and the seed and
 * check scripts import it.
 *
 * Prisma 7 talks to Postgres through a driver adapter (`pg` here). In development,
 * hot reload re-runs this module, so the client lives on `globalThis`: one pool of
 * connections, not a new one per edit.
 *
 * Invariant 10 (every external call has a timeout): the database is a network
 * call too. A connection that can't open in 5 s, or a query that takes over 10 s,
 * fails instead of hanging the page. The studio's error state takes it from there.
 */
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/lib/generated/prisma/client";

function createClient() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error("DATABASE_URL is not set (see .env.example).");

  const adapter = new PrismaPg({
    connectionString,
    connectionTimeoutMillis: 5_000,
    query_timeout: 10_000,
  });
  return new PrismaClient({ adapter });
}

const globalForPrisma = globalThis as unknown as { prisma?: ReturnType<typeof createClient> };

export const prisma = globalForPrisma.prisma ?? createClient();

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = prisma;
