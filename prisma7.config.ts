import "dotenv/config";
import { defineConfig, env } from "prisma/config";

/** Prisma CLI settings (Prisma 7.10+ reads `prisma7.config.ts` first). The app reads DATABASE_URL in `lib/prisma.ts`. */
export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
    seed: "tsx prisma/seed.ts",
  },
  datasource: {
    url: env("DATABASE_URL"),
  },
});
