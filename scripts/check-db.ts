/**
 * npm run check:db (plan 05): prove the database refuses what the data model forbids,
 * and that reads only ever return the caller's own chats.
 *
 * Principle: the database is the last line of defense. Each refusal case runs in its
 * own transaction: build a small fixture, try one bad write, record the answer, then
 * roll back. Nothing is ever kept. (A refused statement aborts a Postgres transaction,
 * so cases can't share one.)
 *
 * The ownership cases call the real `lib/data` functions against the seeded rows,
 * so run `npx prisma db seed` first.
 */
import "dotenv/config";
import { randomUUID } from "node:crypto";
import { Prisma } from "@/lib/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { createChatWithPhoto, getChat, listChats } from "@/lib/data/chats";

type Tx = Prisma.TransactionClient;

const MONTH = new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), 1));
const LAST_MONTH = new Date(Date.UTC(MONTH.getUTCFullYear(), MONTH.getUTCMonth() - 1, 1));

let failures = 0;
function report(ok: boolean, label: string, detail: string) {
  if (!ok) failures++;
  console.log(`${ok ? "✅" : "❌"} ${label} — ${detail}`);
}

/** Two users, three chats, and the rows a real conversation would have made. */
async function fixture(tx: Tx) {
  const a = `check_a_${randomUUID()}`;
  const b = `check_b_${randomUUID()}`;
  await tx.user.createMany({ data: [{ id: a }, { id: b }] });
  await tx.usageMonth.create({ data: { userId: a, month: MONTH, used: 1 } });

  const chatA = await tx.chat.create({ data: { userId: a, title: "A's chat" } });
  const chatA2 = await tx.chat.create({ data: { userId: a, title: "A's other chat" } });
  const chatB = await tx.chat.create({ data: { userId: b, title: "B's chat" } });

  const upload = (chatId: string, userId: string) =>
    tx.asset.create({
      data: {
        chatId,
        userId,
        kind: "upload",
        publicId: `check/${randomUUID()}`,
        cloudinaryAssetId: `check-${randomUUID()}`,
        width: 10,
        height: 10,
        bytes: 100,
        format: "jpg",
      },
    });
  const photoA = await upload(chatA.id, a);
  const photoA2 = await upload(chatA2.id, a);

  const message = await tx.message.create({
    data: { chatId: chatA.id, userId: a, action: "generate", text: "A prompt", photoAssetId: photoA.id, idempotencyKey: "key-1" },
  });
  const job = await tx.generation.create({
    data: {
      chatId: chatA.id,
      userId: a,
      messageId: message.id,
      action: "generate",
      sourceAssetId: photoA.id,
      status: "succeeded",
      cost: 1,
      usageMonth: MONTH,
      idempotencyKey: "key-1:1",
      startedAt: new Date(),
      finishedAt: new Date(),
    },
  });
  const ad = await tx.asset.create({
    data: {
      chatId: chatA.id,
      userId: a,
      kind: "result",
      parentId: photoA.id,
      generationId: job.id,
      publicId: `generations/${job.id}`,
      cloudinaryAssetId: `check-${randomUUID()}`,
      width: 10,
      height: 10,
      bytes: 100,
      format: "png",
    },
  });
  return { a, b, chatA, chatA2, chatB, photoA, photoA2, message, ad };
}

type Fixture = Awaited<ReturnType<typeof fixture>>;

/** A fill job on the fixture's ad: the base for the rendition and ledger cases. */
function fill(f: Fixture, overrides: Partial<Prisma.GenerationUncheckedCreateInput> = {}) {
  return {
    chatId: f.chatA.id,
    userId: f.a,
    action: "fill",
    sourceAssetId: f.ad.id,
    cost: 1,
    usageMonth: MONTH,
    idempotencyKey: randomUUID(),
    ...overrides,
  } satisfies Prisma.GenerationUncheckedCreateInput;
}

class Rollback extends Error {}

/** Postgres's answer, in one line: which rule refused the write. */
function describe(error: unknown) {
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    // The pg adapter keeps Postgres's own code and message; the message names the constraint.
    const cause = (error.meta?.driverAdapterError as { cause?: { originalCode?: string; originalMessage?: string } })?.cause;
    const constraint = cause?.originalMessage?.match(/constraint "([^"]+)"/)?.[1] ?? "?";
    return `${error.code} (Postgres ${cause?.originalCode ?? "?"}) ${constraint}`;
  }
  return error instanceof Error ? error.message.split("\n").at(-1)!.slice(0, 160) : String(error);
}

/** Expect `write` to be refused with `code`. Everything, fixture included, is rolled back. */
async function refused(label: string, code: string, write: (tx: Tx, f: Fixture) => Promise<unknown>) {
  let outcome = "";
  let ok = false;
  try {
    await prisma.$transaction(
      async (tx) => {
        const f = await fixture(tx);
        try {
          await write(tx, f);
          outcome = "accepted (should have been refused)";
        } catch (error) {
          outcome = `refused: ${describe(error)}`;
          ok = error instanceof Prisma.PrismaClientKnownRequestError && error.code === code;
        }
        throw new Rollback();
      },
      { timeout: 30_000, maxWait: 10_000 },
    );
  } catch (error) {
    if (!(error instanceof Rollback)) outcome = `fixture failed: ${describe(error)}`;
  }
  report(ok, label, outcome);
}

async function refusals() {
  console.log("Refused writes (each rolled back):");

  await refused("An asset in another user's chat", "P2003", (tx, f) =>
    tx.asset.create({
      data: {
        chatId: f.chatA.id,
        userId: f.b,
        kind: "upload",
        publicId: `check/${randomUUID()}`,
        cloudinaryAssetId: `check-${randomUUID()}`,
        width: 10,
        height: 10,
        bytes: 100,
        format: "jpg",
      },
    }),
  );

  await refused("Selecting an image from another chat", "P2003", (tx, f) =>
    tx.chat.update({ where: { id: f.chatA2.id }, data: { selectedAssetId: f.ad.id } }),
  );

  await refused("A job sourcing another chat's image", "P2003", (tx, f) =>
    tx.generation.create({ data: fill(f, { sourceAssetId: f.photoA2.id }) }),
  );

  await refused("A duplicate message key", "P2002", (tx, f) =>
    tx.message.create({
      data: { chatId: f.chatA.id, userId: f.a, action: "generate", text: "Again", idempotencyKey: "key-1" },
    }),
  );

  await refused("An edit without a source", "P2039", (tx, f) =>
    tx.message.create({ data: { chatId: f.chatA.id, userId: f.a, action: "edit", text: "Edit it", idempotencyKey: "key-2" } }),
  );

  await refused("Usage below 0", "P2039", (tx, f) =>
    tx.usageMonth.update({ where: { userId_month: { userId: f.a, month: MONTH } }, data: { used: { decrement: 2 } } }),
  );

  await refused("A failed job without an error", "P2039", (tx, f) =>
    tx.generation.create({ data: fill(f, { status: "failed", startedAt: new Date(), finishedAt: new Date() }) }),
  );

  await refused("A charge to a month with no counter", "P2003", (tx, f) =>
    tx.generation.create({ data: fill(f, { usageMonth: LAST_MONTH }) }),
  );

  await refused("A second live fill of the same ad", "P2002", async (tx, f) => {
    await tx.generation.create({ data: fill(f) });
    await tx.generation.create({ data: fill(f) });
  });
}

/** Deleting a user removes every row they own, in one statement (then rolled back). */
async function cascade() {
  let detail = "";
  let ok = false;
  try {
    await prisma.$transaction(
      async (tx) => {
        const f = await fixture(tx);
        await tx.user.delete({ where: { id: f.a } });
        const left = {
          chats: await tx.chat.count({ where: { userId: f.a } }),
          messages: await tx.message.count({ where: { userId: f.a } }),
          assets: await tx.asset.count({ where: { userId: f.a } }),
          generations: await tx.generation.count({ where: { userId: f.a } }),
          usage: await tx.usageMonth.count({ where: { userId: f.a } }),
        };
        const bChats = await tx.chat.count({ where: { userId: f.b } });
        ok = Object.values(left).every((n) => n === 0) && bChats === 1;
        detail = `rows left for the deleted user ${JSON.stringify(left)}, the other user's chats ${bChats}`;
        throw new Rollback();
      },
      { timeout: 30_000, maxWait: 10_000 },
    );
  } catch (error) {
    if (!(error instanceof Rollback)) detail = `failed: ${describe(error)}`;
  }
  report(ok, "Deleting a user cascades to all five tables", detail);
}

/** The real read functions, on the seeded rows. */
async function ownership() {
  console.log("\nOwnership (lib/data on the seeded rows):");
  const seedUser = process.env.SEED_USER_ID?.trim();
  if (!seedUser) {
    report(false, "SEED_USER_ID", "not set in .env");
    return;
  }

  const mine = await listChats(seedUser);
  const theirs = await listChats("user_other");
  const stranger = await listChats(`check_${randomUUID()}`);
  const mineIds = new Set(mine.map((c) => c.id));

  report(mine.length === 5, "The seed account lists its own chats", `${mine.length} chats`);
  report(
    theirs.length === 1 && !theirs.some((c) => mineIds.has(c.id)),
    "user_other sees none of the seed account's chats",
    `${theirs.length} chat(s), ${theirs.filter((c) => mineIds.has(c.id)).length} shared`,
  );
  report(stranger.length === 0, "A new account sees no chats", `${stranger.length} chats`);

  const perfume = mine.find((c) => c.title === "Perfume Campaign");
  const otherChat = theirs[0];
  if (!perfume || !otherChat) {
    report(false, "Seeded chats present", "run `npx prisma db seed` first");
    return;
  }

  const own = await getChat(seedUser, perfume.id);
  report(own !== null && own.messages.length === 4, "The owner opens their chat", `${own?.messages.length ?? 0} messages`);
  report((await getChat("user_other", perfume.id)) === null, "Another user opens it", "null (404)");
  report((await getChat(seedUser, otherChat.id)) === null, "The seed account opens user_other's chat", "null (404)");
  report((await getChat(seedUser, randomUUID())) === null, "A missing chat id", "null (404)");
  report((await getChat(seedUser, "not-a-uuid")) === null, "A malformed chat id", "null (404), never sent to Postgres");
}

/**
 * Saving a new chat (plan 06) with the real `createChatWithPhoto`. These commit, so they
 * run as a throwaway user that is deleted at the end (the cascade removes every row).
 */
async function newChats() {
  console.log("\nSaving a new chat (plan 06):");
  const user = `check_new_${randomUUID()}`;
  const other = `check_new_${randomUUID()}`;
  const photo = (id = randomUUID()) => ({
    publicId: `users/${user}/uploads/${id}`,
    cloudinaryAssetId: `check-${id}`,
    format: "jpg" as const,
    bytes: 1000,
    width: 100,
    height: 100,
  });
  const rows = async (userId: string) => ({
    chats: await prisma.chat.count({ where: { userId } }),
    assets: await prisma.asset.count({ where: { userId } }),
    messages: await prisma.message.count({ where: { userId } }),
  });

  try {
    const key = randomUUID();
    const input = { photo: photo(), prompt: "Perfume on white silk, soft morning light", idempotencyKey: key };
    const first = await createChatWithPhoto(user, input);
    report(first.ok && !first.repeat, "A new chat saves chat, photo and prompt", JSON.stringify(await rows(user)));

    const again = await Promise.all([createChatWithPhoto(user, input), createChatWithPhoto(user, input)]);
    const sameChat = again.every((r) => r.ok && r.repeat && first.ok && r.chatId === first.chatId);
    const after = await rows(user);
    report(
      sameChat && after.chats === 1 && after.assets === 1 && after.messages === 1,
      "The same key twice at once returns the same chat and writes nothing",
      JSON.stringify(after),
    );

    const reused = await createChatWithPhoto(user, { ...input, idempotencyKey: randomUUID() });
    report(!reused.ok && reused.reason === "photo_in_use", "The same photo with a new key", JSON.stringify(reused));

    const stolenKey = await createChatWithPhoto(other, { ...input, photo: photo() });
    report(
      stolenKey.ok && !stolenKey.repeat && first.ok && stolenKey.chatId !== first.chatId,
      "Another user with the same key gets their own chat",
      stolenKey.ok ? "a new chat" : JSON.stringify(stolenKey),
    );

    await prisma.user.update({ where: { id: user }, data: { deletedAt: new Date() } });
    const deleted = await createChatWithPhoto(user, { ...input, photo: photo(), idempotencyKey: randomUUID() });
    report(!deleted.ok && deleted.reason === "account_deleted", "A deleted account can't write", JSON.stringify(deleted));
  } finally {
    await prisma.user.deleteMany({ where: { id: { in: [user, other] } } });
  }
}

async function main() {
  await refusals();
  await cascade();
  await newChats();
  await ownership();
  console.log(failures === 0 ? "\nAll checks passed." : `\n${failures} check(s) failed.`);
  process.exitCode = failures === 0 ? 0 : 1;
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
