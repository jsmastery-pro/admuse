/**
 * npm run probe:vision (plan 14): ONE real Cloudinary AI Vision call on an existing
 * private upload of SEED_USER_ID, to see the answer, its token count and the quota, and to
 * prove an `authenticated` asset can be read by `asset_id`. Asks first.
 *
 *   npm run probe:vision            # describe, print, don't cache
 *   npm run probe:vision -- --cache # also cache it on the photo and read it back (Admin API, free)
 */
import "dotenv/config";
import { createInterface } from "node:readline/promises";
import { prisma } from "@/lib/prisma";
import { sdk } from "@/lib/cloudinary/client";
import { describeProduct, readInsight, saveInsight } from "@/lib/cloudinary/vision";

async function main() {
  const userId = process.env.SEED_USER_ID?.trim();
  if (!userId) throw new Error("SEED_USER_ID is not set");
  const photo = await prisma.asset.findFirst({
    where: { userId, kind: "upload", publicId: { startsWith: `users/${userId}/uploads/` } },
    orderBy: { createdAt: "desc" },
    select: { publicId: true, cloudinaryAssetId: true },
  });
  if (!photo) throw new Error("no real upload for SEED_USER_ID");
  console.log(`Photo: ${photo.publicId} (asset ${photo.cloudinaryAssetId})`);

  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const answer = await rl.question("Spend 1 AI Vision call on it? (y/N) ");
  rl.close();
  if (answer.trim().toLowerCase() !== "y") return console.log("Nothing spent.");

  const started = Date.now();
  const result = await describeProduct(photo.cloudinaryAssetId);
  console.log(`\n${Date.now() - started} ms`);
  console.log(JSON.stringify(result, null, 2));

  if (result.ok && process.argv.includes("--cache")) {
    console.log("\ncached:", await saveInsight(photo.publicId, result.insight));
    const stored = await sdk().api.resource(photo.publicId, { type: "authenticated", resource_type: "image", context: true });
    const back = readInsight((stored as { context?: unknown }).context);
    console.log("read back equal:", JSON.stringify(back) === JSON.stringify(result.insight));
  }
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
