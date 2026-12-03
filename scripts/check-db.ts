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
import { createChatWithPhoto, getChat, getMessageAds, listChats } from "@/lib/data/chats";
import { claim, complete, fail, saveTask } from "@/lib/jobs/transitions";
import { runJob } from "@/lib/jobs/run";
import { CREATIVE_KEY, cleanInsight, creativePrompts, editPrompt, fillRequest, seedFor, SENT_PROMPT_MAX } from "@/lib/actions/ad-direction";
import { queueEdit, saveHeadline, selectAd } from "@/lib/data/edits";
import { queueFill } from "@/lib/data/renditions";
import { queueRound } from "@/lib/data/rounds";
import { getDownload } from "@/lib/data/downloads";
import { entitlementsFrom, historySince } from "@/lib/entitlements";
import { monthlyHistory } from "@/lib/data/history";
import { charge } from "@/lib/data/usage";
import type { Caller } from "@/lib/data/types";

type Tx = Prisma.TransactionClient;

/** These cases test ownership, keys and races, not plan limits (those are `check:credits`). */
const NO_LIMIT = 1_000_000;

const MONTH = new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), 1));
const LAST_MONTH = new Date(Date.UTC(MONTH.getUTCFullYear(), MONTH.getUTCMonth() - 1, 1));

let failures = 0;
function report(ok: boolean, label: string, detail: string) {
  if (!ok) failures++;
  console.log(`${ok ? "✅" : "❌"} ${label} — ${detail}`);
}

/** Two users, three chats, and the rows a real conversation would have made. */
async function fixture(tx: Tx) {
  const a = `user_check_a_${randomUUID()}`;
  const b = `user_check_b_${randomUUID()}`;
  await tx.user.createMany({ data: [{ id: a }, { id: b }] });
  await tx.workspace.createMany({ data: [{ id: a, kind: "personal" }, { id: b, kind: "personal" }] });
  await tx.usageMonth.create({ data: { workspaceId: a, month: MONTH, used: 1 } });

  const chatA = await tx.chat.create({ data: { workspaceId: a, userId: a, title: "A's chat" } });
  const chatA2 = await tx.chat.create({ data: { workspaceId: a, userId: a, title: "A's other chat" } });
  const chatB = await tx.chat.create({ data: { workspaceId: b, userId: b, title: "B's chat" } });

  const upload = (chatId: string, userId: string) =>
    tx.asset.create({
      data: {
        chatId,
        workspaceId: userId,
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
    data: { chatId: chatA.id, workspaceId: a, userId: a, action: "generate", text: "A prompt", photoAssetId: photoA.id, idempotencyKey: "key-1" },
  });
  const job = await tx.generation.create({
    data: {
      chatId: chatA.id,
      workspaceId: a,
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
      workspaceId: a,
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
    workspaceId: f.a,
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

/** A person in their Personal workspace (plan 19): its id is their user id. */
const personal = (userId: string): Caller => ({ userId, workspaceId: userId, kind: "personal" });

/**
 * Remove throwaway rows: workspaces first (their rows cascade), then the people. A person
 * who wrote rows can't be deleted before them (`userId` is ON DELETE RESTRICT, plan 19).
 */
async function cleanup(ids: string[]) {
  await prisma.workspace.deleteMany({ where: { id: { in: ids } } });
  await prisma.user.deleteMany({ where: { id: { in: ids } } });
}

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

  await refused("An asset in another workspace's chat", "P2003", (tx, f) =>
    tx.asset.create({
      data: {
        chatId: f.chatA.id,
        workspaceId: f.b,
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
      data: { chatId: f.chatA.id, workspaceId: f.a, userId: f.a, action: "generate", text: "Again", idempotencyKey: "key-1" },
    }),
  );

  await refused("An edit without a source", "P2039", (tx, f) =>
    tx.message.create({ data: { chatId: f.chatA.id, workspaceId: f.a, userId: f.a, action: "edit", text: "Edit it", idempotencyKey: "key-2" } }),
  );

  await refused("Usage below 0", "P2039", (tx, f) =>
    tx.usageMonth.update({ where: { workspaceId_month: { workspaceId: f.a, month: MONTH } }, data: { used: { decrement: 2 } } }),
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

  await refused(`A prompt over ${SENT_PROMPT_MAX} characters (plan 08)`, "P2039", (tx, f) =>
    tx.generation.create({ data: fill(f, { prompt: "a".repeat(SENT_PROMPT_MAX + 1) }) }),
  );

  await refused("An empty prompt (plan 08)", "P2039", (tx, f) =>
    tx.generation.create({ data: fill(f, { prompt: "" }) }),
  );

  await refused("A malformed direction key (plan 08)", "P2039", (tx, f) =>
    tx.generation.create({ data: fill(f, { prompt: "A prompt", direction: "Bad Key" }) }),
  );

  await refused("A direction without a prompt (plan 08)", "P2039", (tx, f) =>
    tx.generation.create({ data: fill(f, { direction: "studio-v1" }) }),
  );

  await refused("Deleting a person who wrote rows (plan 19: tombstoned, never deleted)", "P2003", (tx, f) =>
    tx.user.delete({ where: { id: f.a } }),
  );
}

/** Deleting a workspace removes every row it owns, in one statement (then rolled back; plan 19). */
async function cascade() {
  let detail = "";
  let ok = false;
  try {
    await prisma.$transaction(
      async (tx) => {
        const f = await fixture(tx);
        await tx.workspace.delete({ where: { id: f.a } });
        const left = {
          chats: await tx.chat.count({ where: { workspaceId: f.a } }),
          messages: await tx.message.count({ where: { workspaceId: f.a } }),
          assets: await tx.asset.count({ where: { workspaceId: f.a } }),
          generations: await tx.generation.count({ where: { workspaceId: f.a } }),
          usage: await tx.usageMonth.count({ where: { workspaceId: f.a } }),
        };
        const bChats = await tx.chat.count({ where: { workspaceId: f.b } });
        ok = Object.values(left).every((n) => n === 0) && bChats === 1;
        detail = `rows left in the deleted workspace ${JSON.stringify(left)}, the other workspace's chats ${bChats}`;
        throw new Rollback();
      },
      { timeout: 30_000, maxWait: 10_000 },
    );
  } catch (error) {
    if (!(error instanceof Rollback)) detail = `failed: ${describe(error)}`;
  }
  report(ok, "Deleting a workspace cascades to all five tables", detail);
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

  // At least the 5 seeded chats: SEED_USER_ID is a real account, so it may have made more.
  report(mine.length >= 5, "The seed account lists its own chats", `${mine.length} chats`);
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
  const user = `user_check_new_${randomUUID()}`;
  const other = `user_check_new_${randomUUID()}`;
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
    const input = { photo: photo(), prompt: "Perfume on white silk, soft morning light", variations: 2, idempotencyKey: key, limit: NO_LIMIT };
    const first = await createChatWithPhoto(personal(user), input);
    report(first.ok && !first.repeat, "A new chat saves chat, photo and prompt", JSON.stringify(await rows(user)));

    const again = await Promise.all([createChatWithPhoto(personal(user), input), createChatWithPhoto(personal(user), input)]);
    const sameChat = again.every((r) => r.ok && r.repeat && first.ok && r.chatId === first.chatId);
    const after = await rows(user);
    report(
      sameChat && after.chats === 1 && after.assets === 1 && after.messages === 1,
      "The same key twice at once returns the same chat and writes nothing",
      JSON.stringify(after),
    );

    const reused = await createChatWithPhoto(personal(user), { ...input, idempotencyKey: randomUUID() });
    report(!reused.ok && reused.reason === "photo_in_use", "The same photo with a new key", JSON.stringify(reused));

    const stolenKey = await createChatWithPhoto(personal(other), { ...input, photo: photo() });
    report(
      stolenKey.ok && !stolenKey.repeat && first.ok && stolenKey.chatId !== first.chatId,
      "Another user with the same key gets their own chat",
      stolenKey.ok ? "a new chat" : JSON.stringify(stolenKey),
    );

    await prisma.user.update({ where: { id: user }, data: { deletedAt: new Date() } });
    const deleted = await createChatWithPhoto(personal(user), { ...input, photo: photo(), idempotencyKey: randomUUID() });
    report(!deleted.ok && deleted.reason === "account_deleted", "A deleted account can't write", JSON.stringify(deleted));
  } finally {
    await cleanup([user, other]);
  }
}

/**
 * Jobs (plan 07): queued with the chat, then moved only by compare-and-set. These use the
 * real `createChatWithPhoto` and `lib/jobs/transitions` against the database, with no
 * Cloudinary calls, as a throwaway user deleted at the end.
 */
async function jobs() {
  console.log("\nJobs (plan 07):");
  const user = `user_check_jobs_${randomUUID()}`;
  const other = `user_check_jobs_${randomUUID()}`;
  const id = randomUUID();
  const input = {
    photo: {
      publicId: `users/${user}/uploads/${id}`,
      cloudinaryAssetId: `check-${id}`,
      format: "jpg" as const,
      bytes: 1000,
      width: 100,
      height: 100,
    },
    prompt: "Sneaker on a yellow wall, hard light",
    variations: 2,
    idempotencyKey: randomUUID(),
    limit: NO_LIMIT,
  };
  const stored = (jobId: string) => ({
    publicId: `generations/${jobId}`,
    cloudinaryAssetId: `check-${randomUUID()}`,
    format: "png",
    bytes: 2000,
    width: 1536,
    height: 2048,
  });

  try {
    const first = await createChatWithPhoto(personal(user), input);
    if (!first.ok) throw new Error(`createChatWithPhoto: ${JSON.stringify(first)}`);
    const queued = await prisma.generation.findMany({ where: { userId: user }, orderBy: [{ createdAt: "asc" }, { id: "asc" }] });
    const usage = await prisma.usageMonth.findUnique({ where: { workspaceId_month: { workspaceId: user, month: MONTH } } });
    report(
      first.jobIds.length === 2 && queued.length === 2 && queued.every((j) => j.status === "queued" && j.cost === 1) && usage?.used === 2,
      "Generate queues 2 jobs at cost 1 with the chat and charges 2 (plan 12)",
      `${queued.length} jobs ${queued.map((j) => `${j.status}/${j.cost}`).join(", ")}, used ${usage?.used}`,
    );

    const repeat = await createChatWithPhoto(personal(user), input);
    const count = await prisma.generation.count({ where: { userId: user } });
    report(
      repeat.ok && repeat.repeat && repeat.chatId === first.chatId && repeat.jobIds.length === 2 && count === 2,
      "A repeat key adds no jobs and hands back the still-queued ones to re-kick",
      `${count} jobs, ${repeat.ok ? repeat.jobIds.length : 0} to re-kick`,
    );

    const [j1, j2] = first.jobIds;
    const claims = await Promise.all([claim(user, j1), claim(user, j1), claim(user, j1)]);
    report(claims.filter(Boolean).length === 1, "Three runners race to claim one job: exactly one wins", JSON.stringify(claims));
    report(!(await claim(other, j2)), "Another user can't claim the job", "0 rows");

    const tasks = [await saveTask(user, j1, "abc123"), await saveTask(user, j1, "def456")];
    report(tasks[0] && !tasks[1], "The task id is saved once", JSON.stringify(tasks));

    const fails = [await fail(user, j1, "refused: user_error MG_00001 (HTTP 400)"), await fail(user, j1, "again")];
    const lateComplete = await complete(user, j1, stored(j1));
    const j1Assets = await prisma.asset.count({ where: { generationId: j1 } });
    report(
      fails[0] && !fails[1] && !lateComplete && j1Assets === 0,
      "Fail moves a job once; a complete after it changes nothing and saves no image",
      `fail ${JSON.stringify(fails)}, complete ${lateComplete}, assets ${j1Assets}`,
    );

    // A job that cost 1 (lesson 10's price), to prove the refund happens exactly once.
    const message = await prisma.message.findFirstOrThrow({ where: { userId: user }, select: { id: true, photoAssetId: true } });
    const paid = await prisma.generation.create({
      data: {
        chatId: first.chatId,
        workspaceId: user,
        userId: user,
        messageId: message.id,
        action: "generate",
        sourceAssetId: message.photoAssetId!,
        cost: 1,
        usageMonth: MONTH,
        idempotencyKey: `${input.idempotencyKey}:paid`,
      },
    });
    await prisma.usageMonth.update({ where: { workspaceId_month: { workspaceId: user, month: MONTH } }, data: { used: 1 } });
    await claim(user, paid.id);
    await Promise.all([fail(user, paid.id, "timed out"), fail(user, paid.id, "timed out")]);
    const refunded = await prisma.usageMonth.findUniqueOrThrow({ where: { workspaceId_month: { workspaceId: user, month: MONTH } } });
    report(refunded.used === 0, "Two fails at once refund a paid job exactly once", `used 1 → ${refunded.used}`);

    await claim(user, j2);
    const done = [await complete(user, j2, stored(j2)), await complete(user, j2, stored(j2))];
    const result = await prisma.asset.findMany({ where: { generationId: j2 } });
    const chat = await prisma.chat.findUniqueOrThrow({ where: { id: first.chatId } });
    report(
      done[0] && !done[1] && result.length === 1 && result[0].kind === "result" && result[0].parentId === message.photoAssetId,
      "Complete saves one result image, child of the photo; a second complete changes nothing",
      `complete ${JSON.stringify(done)}, ${result.length} asset(s)`,
    );
    report(chat.selectedAssetId === result[0]?.id, "The first finished ad is selected", "selectedAssetId = its asset");

    // A later ad finishes after something is already selected: the selection stays.
    const late = await prisma.generation.create({
      data: { ...queuedLike(first.chatId, user, message), idempotencyKey: `${input.idempotencyKey}:late` },
    });
    await claim(user, late.id);
    await complete(user, late.id, stored(late.id));
    const still = await prisma.chat.findUniqueOrThrow({ where: { id: first.chatId } });
    report(still.selectedAssetId === result[0]?.id, "A slower ad doesn't take over the selection", "unchanged");

    const ads = await getMessageAds(user, message.id);
    report(
      ads?.map((ad) => ad.status).join(",") === "failed,succeeded,failed,succeeded" && ads[1].formats !== null && ads[0].formats === null,
      "The status read returns every ad of the message, images only for succeeded ones",
      ads?.map((ad) => ad.status).join(", ") ?? "null",
    );
    report((await getMessageAds(other, message.id)) === null, "Another user's status read", "null (404)");
    report((await getMessageAds(user, randomUUID())) === null, "A missing message id", "null (404)");
    report((await getMessageAds(user, "not-a-uuid")) === null, "A malformed message id", "null (404), never sent to Postgres");

    const waiting = await prisma.generation.create({
      data: { ...queuedLike(first.chatId, user, message), idempotencyKey: `${input.idempotencyKey}:deleted` },
    });
    await prisma.user.update({ where: { id: user }, data: { deletedAt: new Date() } });
    report(!(await claim(user, waiting.id)), "A job of an account being deleted isn't started", "0 rows");
  } finally {
    await cleanup([user, other]);
  }
}

function queuedLike(chatId: string, userId: string, message: { id: string; photoAssetId: string | null }) {
  return {
    chatId,
    workspaceId: userId,
    userId,
    messageId: message.id,
    action: "generate" as const,
    sourceAssetId: message.photoAssetId!,
    cost: 0,
    usageMonth: MONTH,
  };
}

/**
 * Prompts (plan 08): the exact prompt is saved with each job when it is queued, differs
 * per variation, never changes on a repeat, and the runner sends nothing without one.
 * Real `createChatWithPhoto` and `runJob`; `fetch` is replaced by a counter that refuses,
 * so any Cloudinary call would show. A throwaway user, deleted at the end.
 */
async function prompts() {
  console.log("\nSaved prompts (plan 08):");
  const user = `user_check_prompts_${randomUUID()}`;
  const words = "  summer   perfume ad. ";
  const id = randomUUID();
  const input = {
    photo: { publicId: `users/${user}/uploads/${id}`, cloudinaryAssetId: `check-${id}`, format: "jpg" as const, bytes: 1000, width: 100, height: 100 },
    prompt: words,
    variations: 4,
    idempotencyKey: randomUUID(),
    limit: NO_LIMIT,
  };
  const saved = async () =>
    prisma.generation.findMany({
      where: { userId: user },
      orderBy: { idempotencyKey: "asc" },
      select: { id: true, idempotencyKey: true, direction: true, prompt: true },
    });

  const realFetch = globalThis.fetch;
  let fetches = 0;
  globalThis.fetch = (async () => {
    fetches++;
    throw new Error("check:db makes no network calls");
  }) as typeof fetch;
  try {
    const first = await createChatWithPhoto(personal(user), input);
    if (!first.ok) throw new Error(`createChatWithPhoto: ${JSON.stringify(first)}`);
    const jobs = await saved();
    // Plan 16: the creative brief, one angle per job from this press's key.
    const expected = creativePrompts(words, input.idempotencyKey, 4);
    report(
      jobs.length === 4 && jobs.every((job, i) => job.prompt === expected[i] && job.direction === CREATIVE_KEY),
      "Each job saves the exact creative prompt for its angle",
      jobs.map((job) => `${job.idempotencyKey.split(":")[1]}=${job.direction} (${job.prompt?.length} chars)`).join(", "),
    );
    report(new Set(jobs.map((job) => job.prompt)).size === 4, "Four variations get four different prompts", "4 distinct");
    report(
      jobs.every((job) => job.prompt?.startsWith("Create a finished, original advertisement for the product shown in [1].") && job.prompt.includes("Client brief: summer perfume ad.")),
      "Every prompt starts with the creative brief and carries the user's words, tidied",
      "Client brief: summer perfume ad.",
    );

    await createChatWithPhoto(personal(user), input);
    report(JSON.stringify(await saved()) === JSON.stringify(jobs), "A repeat press changes no saved prompt", "identical rows");

    // A job queued before plan 08: no prompt. The runner fails it without calling Cloudinary.
    const message = await prisma.message.findFirstOrThrow({ where: { userId: user }, select: { id: true, photoAssetId: true } });
    const legacy = await prisma.generation.create({
      data: { ...queuedLike(first.chatId, user, message), idempotencyKey: `${input.idempotencyKey}:legacy` },
    });
    await runJob(user, legacy.id);
    const after = await prisma.generation.findUniqueOrThrow({ where: { id: legacy.id }, select: { status: true, error: true, providerTaskId: true } });
    report(
      after.status === "failed" && after.error === "no saved prompt" && after.providerTaskId === null && fetches === 0,
      "A job with no saved prompt fails without a network call",
      `${after.status}, "${after.error}", ${fetches} fetch call(s)`,
    );
  } finally {
    globalThis.fetch = realFetch;
    await cleanup([user]);
  }
}

/**
 * Edits and versions (plan 09): an edit is a new message and job on a finished version;
 * its result is a new Asset whose parent is that version; going back moves only the
 * chat's selection. Real `queueEdit`, `selectAd` and transitions, no Cloudinary calls,
 * as throwaway users deleted at the end.
 */
async function edits() {
  console.log("\nEdits and versions (plan 09):");
  const user = `user_check_edits_${randomUUID()}`;
  const other = `user_check_edits_${randomUUID()}`;
  const photo = (owner: string) => {
    const id = randomUUID();
    return { publicId: `users/${owner}/uploads/${id}`, cloudinaryAssetId: `check-${id}`, format: "jpg" as const, bytes: 1000, width: 100, height: 100 };
  };
  const stored = (jobId: string) => ({
    publicId: `generations/${jobId}`,
    cloudinaryAssetId: `check-${randomUUID()}`,
    format: "png",
    bytes: 2000,
    width: 1536,
    height: 2048,
  });
  const finish = async (jobId: string) => {
    await claim(user, jobId);
    await complete(user, jobId, stored(jobId));
    return prisma.asset.findUniqueOrThrow({ where: { generationId: jobId } });
  };
  const selected = async (chatId: string) => (await prisma.chat.findUniqueOrThrow({ where: { id: chatId } })).selectedAssetId;
  const edit = (chatId: string, adId: string, action: "edit" | "background" | "remove", text: string, key = randomUUID()) =>
    queueEdit(personal(user), { chatId, adId, action, text, idempotencyKey: key, limit: NO_LIMIT });

  try {
    const chat = await createChatWithPhoto(personal(user), { photo: photo(user), prompt: "Perfume on white silk", variations: 2, idempotencyKey: randomUUID(), limit: NO_LIMIT });
    const second = await createChatWithPhoto(personal(user), { photo: photo(user), prompt: "Another chat", variations: 2, idempotencyKey: randomUUID(), limit: NO_LIMIT });
    await createChatWithPhoto(personal(other), { photo: photo(other), prompt: "Someone else", variations: 2, idempotencyKey: randomUUID(), limit: NO_LIMIT });
    if (!chat.ok || !second.ok) throw new Error("createChatWithPhoto failed");
    const [ad1, ad2] = chat.jobIds;
    const v1 = await finish(ad1);
    await claim(user, ad2);
    await fail(user, ad2, "refused: check");
    const before = await prisma.asset.findMany({ where: { userId: user }, orderBy: { id: "asc" } });

    // An edit of V1.
    const usedBefore = (await prisma.usageMonth.findUnique({ where: { workspaceId_month: { workspaceId: user, month: MONTH } } }))?.used ?? 0;
    const key = randomUUID();
    const queued = await edit(chat.chatId, ad1, "edit", "make the bottle matte black", key);
    const message = await prisma.message.findFirst({ where: { userId: user, idempotencyKey: key } });
    const job = queued.ok ? await prisma.generation.findUniqueOrThrow({ where: { id: queued.jobIds[0] } }) : null;
    const v1Job = await prisma.generation.findUniqueOrThrow({ where: { id: ad1 } });
    const usage = await prisma.usageMonth.findUnique({ where: { workspaceId_month: { workspaceId: user, month: MONTH } } });
    report(
      queued.ok && message?.action === "edit" && message.sourceAssetId === v1.id && message.photoAssetId === null &&
        job?.status === "queued" && job.action === "edit" && job.sourceAssetId === v1.id && job.cost === 1 && usage?.used === usedBefore + 1,
      "An edit saves one message and one queued job on the version, and charges 1 (plan 12)",
      `message ${message?.action}, job ${job?.action}/${job?.status}/cost ${job?.cost}, used ${usedBefore} → ${usage?.used}`,
    );
    report(
      job?.prompt === editPrompt("make the bottle matte black") && job.direction === v1Job.direction && job.direction !== null,
      "The edit saves its exact prompt and inherits the ad's direction",
      `direction ${job?.direction}`,
    );

    const repeat = await Promise.all([edit(chat.chatId, ad1, "edit", "make the bottle matte black", key), edit(chat.chatId, ad1, "edit", "make the bottle matte black", key)]);
    const count = await prisma.message.count({ where: { userId: user, sourceAssetId: { not: null } } });
    report(
      repeat.every((r) => r.ok && r.repeat && r.jobIds[0] === job?.id) && count === 1,
      "The same press twice at once writes nothing new and hands back the queued job",
      `${count} edit message(s)`,
    );

    // Refusals: not found looks the same for every reason (invariant 1).
    const theirs = await queueEdit(personal(other), { chatId: chat.chatId, adId: ad1, action: "edit", text: "steal it", idempotencyKey: randomUUID(), limit: NO_LIMIT });
    const wrongChat = await edit(second.chatId, ad1, "edit", "wrong chat");
    const failedAd = await edit(chat.chatId, ad2, "edit", "a failed ad");
    const unfinished = await edit(chat.chatId, queued.ok ? queued.jobIds[0] : randomUUID(), "edit", "still queued");
    const malformed = await edit(chat.chatId, "not-a-uuid", "edit", "bad id");
    report(
      [theirs, wrongChat, failedAd, unfinished, malformed].every((r) => !r.ok && r.reason === "not_found"),
      "Another user's ad, an ad from another chat, a failed, an unfinished and a malformed one are all not found",
      [theirs, wrongChat, failedAd, unfinished, malformed].map((r) => (r.ok ? "ok" : r.reason)).join(", "),
    );

    // A seeded placeholder ad (not in Cloudinary) is refused.
    const msg = await prisma.message.findFirstOrThrow({ where: { userId: user, chatId: chat.chatId, action: "generate" } });
    const sampleJob = await prisma.generation.create({
      data: { ...queuedLike(chat.chatId, user, msg), idempotencyKey: `sample-${randomUUID()}` },
    });
    await claim(user, sampleJob.id);
    await complete(user, sampleJob.id, { ...stored(sampleJob.id), publicId: `sample/check/${randomUUID()}` });
    const sample = await edit(chat.chatId, sampleJob.id, "background", "");
    report(!sample.ok && sample.reason === "sample", "A sample ad can't be edited", sample.ok ? "ok" : sample.reason);

    // V2 = edit of V1. It completes while V1 is selected, so it takes over the preview.
    await selectAd(user, chat.chatId, ad1);
    const v2 = await finish(job!.id);
    report(v2.parentId === v1.id && (await selected(chat.chatId)) === v2.id, "V2's parent is V1, and it opens because V1 was showing", "parentId = V1, selected = V2");

    // V3 = Background of V2 with no words; V4 = Remove from V3: a chain three edits deep.
    const bgKey = randomUUID();
    const bg = await edit(chat.chatId, v2.generationId!, "background", "", bgKey);
    const bgJob = bg.ok ? await prisma.generation.findUniqueOrThrow({ where: { id: bg.jobIds[0] } }) : null;
    const bgMessage = await prisma.message.findFirst({ where: { userId: user, idempotencyKey: bgKey } });
    report(
      bgJob?.prompt === `gen_background_replace:seed_${seedFor(bgKey)}` && bgMessage?.text === null,
      "Background with no words saves a seed-only effect and no text",
      bgJob?.prompt ?? "none",
    );
    const v3 = await finish(bgJob!.id);
    const rm = await edit(chat.chatId, v3.generationId!, "remove", "the shadow");
    const v4 = await finish(rm.ok ? rm.jobIds[0] : randomUUID());
    const rmJob = await prisma.generation.findUniqueOrThrow({ where: { id: v4.generationId! } });
    report(
      v3.parentId === v2.id && v4.parentId === v3.id && rmJob.prompt === "gen_remove:prompt_the shadow;remove-shadow_true",
      "Edits chain: V4 ← V3 ← V2 ← V1, each a new Asset",
      `chain of ${[v1, v2, v3, v4].length}, remove prompt "${rmJob.prompt}"`,
    );

    const after = await prisma.asset.findMany({ where: { id: { in: before.map((a) => a.id) } }, orderBy: { id: "asc" } });
    const pixels = (a: (typeof before)[number]) => [a.publicId, a.cloudinaryAssetId, a.width, a.height, a.bytes, a.format].join("|");
    report(
      after.length === before.length && after.every((a, i) => pixels(a) === pixels(before[i])),
      "No earlier version changed: every edit only added rows (invariant 6)",
      `${before.length} earlier asset(s) identical`,
    );

    // Go back to V1 and edit again: a branch. While V1 shows, the new one takes over.
    report(await selectAd(user, chat.chatId, ad1), "Going back to V1 saves the selection", "selected = V1");
    const branch = await edit(chat.chatId, ad1, "edit", "warmer light");
    const v5 = await finish(branch.ok ? branch.jobIds[0] : randomUUID());
    const children = await prisma.asset.count({ where: { parentId: v1.id, kind: "result" } });
    report(v5.parentId === v1.id && children === 2 && (await selected(chat.chatId)) === v5.id, "An edit of V1 after going back is a second branch from V1", `${children} children of V1`);

    // A slow edit finishing after the user picked another version doesn't take over.
    const slow = await edit(chat.chatId, ad1, "edit", "cooler light");
    await selectAd(user, chat.chatId, v3.generationId!);
    await finish(slow.ok ? slow.jobIds[0] : randomUUID());
    report((await selected(chat.chatId)) === v3.id, "An edit that lands after the user picked another version leaves their pick", "selected = V3");

    // selectAd refuses what isn't a finished version of this user's chat.
    const refusedPicks = [
      await selectAd(user, second.chatId, ad1),
      await selectAd(other, chat.chatId, ad1),
      await selectAd(user, chat.chatId, ad2),
      await selectAd(user, chat.chatId, "nope"),
    ];
    report(refusedPicks.every((ok) => !ok) && (await selected(chat.chatId)) === v3.id, "selectAd refuses another chat's, another user's, a failed and a malformed ad", JSON.stringify(refusedPicks));
    let fk = "allowed";
    try {
      await prisma.chat.update({ where: { id: second.chatId }, data: { selectedAssetId: v1.id } });
    } catch (error) {
      fk = describe(error);
    }
    report(fk.startsWith("P2003"), "The database refuses selecting an image from another chat", fk);

    // The read: each ad knows its parent and what made it.
    const read = await getChat(user, chat.chatId);
    const all = read?.messages.flatMap((m) => (m.role === "assistant" ? m.ads : [])) ?? [];
    const byId = new Map(all.map((ad) => [ad.id, ad]));
    report(
      byId.get(ad1)?.parentId === null && byId.get(v2.generationId!)?.parentId === ad1 && byId.get(v4.generationId!)?.action === "remove" &&
        byId.get(v4.generationId!)?.parentId === v3.generationId,
      "getChat gives each ad its action and parent ad",
      `${all.length} ads`,
    );
  } finally {
    await cleanup([user, other]);
  }
}

/**
 * Plan 10: headlines are one column, and a version gets one 16:9 fill however many times
 * (or however fast) it is asked for. No Cloudinary call: jobs are moved by hand.
 */
async function fills() {
  console.log("\nHeadlines and the 16:9 fill (plan 10):");
  const user = `user_check_fills_${randomUUID()}`;
  const other = `user_check_fills_${randomUUID()}`;
  const photo = (owner: string) => {
    const id = randomUUID();
    return { publicId: `users/${owner}/uploads/${id}`, cloudinaryAssetId: `check-${id}`, format: "jpg" as const, bytes: 1000, width: 100, height: 100 };
  };
  const stored = (jobId: string, width = 1536, height = 2048) => ({
    publicId: `generations/${jobId}`,
    cloudinaryAssetId: `check-${randomUUID()}`,
    format: "png",
    bytes: 2000,
    width,
    height,
  });
  const fillsOf = (sourceAssetId: string) =>
    prisma.generation.findMany({ where: { userId: user, action: "fill", sourceAssetId }, orderBy: { createdAt: "asc" } });
  const adsOf = async (chatId: string) => {
    const read = await getChat(user, chatId);
    return read?.messages.flatMap((m) => (m.role === "assistant" ? m.ads : [])) ?? [];
  };

  try {
    const chat = await createChatWithPhoto(personal(user), { photo: photo(user), prompt: "Cold brew on marble", variations: 2, idempotencyKey: randomUUID(), limit: NO_LIMIT });
    if (!chat.ok) throw new Error("createChatWithPhoto failed");
    const [ad1, ad2] = chat.jobIds;
    await claim(user, ad1);
    await complete(user, ad1, stored(ad1));
    await claim(user, ad2);
    await complete(user, ad2, stored(ad2));
    const v1 = await prisma.asset.findUniqueOrThrow({ where: { generationId: ad1 } });
    await selectAd(user, chat.chatId, ad1);

    // Headline: one column, set, read back as a text layer, cleared; nobody else's.
    const set = await saveHeadline(user, chat.chatId, ad1, "Cold brew, reimagined");
    const theirs = await saveHeadline(other, chat.chatId, ad1, "Stolen");
    const withHeadline = (await adsOf(chat.chatId)).find((ad) => ad.id === ad1);
    const assets = await prisma.asset.count({ where: { userId: user } });
    report(
      set.ok && !theirs.ok && theirs.reason === "not_found" && withHeadline?.headline === "Cold brew, reimagined" &&
        (withHeadline.formats?.["4:5"].url.includes("l_text:Chakra%20Petch@google") ?? false),
      "A headline is one column, drawn as a text layer, and only by its owner",
      `${assets} asset(s), 4:5 has a text layer: ${withHeadline?.formats?.["4:5"].url.includes("l_text:") ?? false}`,
    );
    report(
      withHeadline?.formats?.["4:5"].url.includes("c_fill,g_auto,w_1080,h_1350/") === true &&
        withHeadline.formats["4:5"].downloadUrl === `/api/ads/${ad1}/download?format=4x5` && withHeadline.formats["16:9"] === null && withHeadline.fill === null,
      "4:5 is a smart crop, downloads go through the route, and 16:9 waits for a fill",
      `16:9 ${withHeadline?.formats?.["16:9"] === null ? "null" : "present"}, fill ${withHeadline?.fill}`,
    );

    // Two presses at once (different keys): one fill.
    const [first, second] = await Promise.all([
      queueFill(personal(user), { chatId: chat.chatId, adId: ad1, idempotencyKey: randomUUID(), limit: NO_LIMIT }),
      queueFill(personal(user), { chatId: chat.chatId, adId: ad1, idempotencyKey: randomUUID(), limit: NO_LIMIT }),
    ]);
    const afterRace = await fillsOf(v1.id);
    report(
      afterRace.length === 1 && first.ok && second.ok && first.jobId === second.jobId && [first.repeat, second.repeat].filter(Boolean).length === 1,
      "Two Extend presses at once make one fill job (the partial unique index decides)",
      `${afterRace.length} fill row(s)`,
    );
    const job = afterRace[0];
    report(
      job.messageId === null && job.prompt === fillRequest() && job.cost === 1 && job.direction === null && job.status === "queued",
      "The fill has no message, saves fill-v1, costs 1 (plan 12)",
      `prompt "${job.prompt}"`,
    );

    // The same press again: nothing new.
    const repeat = await queueFill(personal(user), { chatId: chat.chatId, adId: ad1, idempotencyKey: job.idempotencyKey, limit: NO_LIMIT });
    report(repeat.ok && repeat.repeat && repeat.jobId === job.id && (await fillsOf(v1.id)).length === 1, "The same press again hands back the same job", "1 fill row");

    // It succeeds: a child Asset of the version, not selected, not an ad.
    await claim(user, job.id);
    await complete(user, job.id, stored(job.id, 1920, 1080));
    const fillAsset = await prisma.asset.findUniqueOrThrow({ where: { generationId: job.id } });
    const selectedNow = (await prisma.chat.findUniqueOrThrow({ where: { id: chat.chatId } })).selectedAssetId;
    const ads = await adsOf(chat.chatId);
    const extended = ads.find((ad) => ad.id === ad1);
    report(
      fillAsset.parentId === v1.id && selectedNow === v1.id && !ads.some((ad) => ad.id === job.id) && ads.length === 2,
      "The finished fill is a child Asset of the version, never selected, never listed as an ad",
      `${ads.length} ads, selected = V1`,
    );
    report(
      extended?.fill === "succeeded" && (extended.formats?.["16:9"]?.url.includes(`/generations/${job.id}`) ?? false) &&
        (extended.formats?.["16:9"]?.url.includes("l_text:") ?? false) && !(extended.formats?.["16:9"]?.url.includes("gen_fill") ?? true),
      "16:9 is now a crop of the stored fill, with the headline, and never asks for gen_fill again",
      "16:9 url names generations/<fill id>",
    );

    // After success: another press, any key, gets the same finished fill.
    const later = await queueFill(personal(user), { chatId: chat.chatId, adId: ad1, idempotencyKey: randomUUID(), limit: NO_LIMIT });
    report(later.ok && later.repeat && later.jobId === job.id && later.status === "succeeded" && (await fillsOf(v1.id)).length === 1, "A press after it finished reuses it: still one fill", `status ${later.ok ? later.status : "?"}`);

    // A fill's id is not an ad: refused everywhere an ad id is taken.
    const asAd = [
      (await queueEdit(personal(user), { chatId: chat.chatId, adId: job.id, action: "edit", text: "edit the fill", idempotencyKey: randomUUID(), limit: NO_LIMIT })).ok,
      (await saveHeadline(user, chat.chatId, job.id, "on the fill")).ok,
      (await queueFill(personal(user), { chatId: chat.chatId, adId: job.id, idempotencyKey: randomUUID(), limit: NO_LIMIT })).ok,
      await selectAd(user, chat.chatId, job.id),
    ];
    report(asAd.every((ok) => !ok), "A fill's id is refused by Edit, Headline, Extend and Select", JSON.stringify(asAd));

    // Another user and a failed fill.
    const stolen = await queueFill(personal(other), { chatId: chat.chatId, adId: ad2, idempotencyKey: randomUUID(), limit: NO_LIMIT });
    const v2 = await prisma.asset.findUniqueOrThrow({ where: { generationId: ad2 } });
    const tryOne = await queueFill(personal(user), { chatId: chat.chatId, adId: ad2, idempotencyKey: randomUUID(), limit: NO_LIMIT });
    if (tryOne.ok) {
      await claim(user, tryOne.jobId);
      await fail(user, tryOne.jobId, "refused: check");
    }
    const failedRead = (await adsOf(chat.chatId)).find((ad) => ad.id === ad2);
    const tryTwo = await queueFill(personal(user), { chatId: chat.chatId, adId: ad2, idempotencyKey: randomUUID(), limit: NO_LIMIT });
    const v2Fills = await fillsOf(v2.id);
    report(
      !stolen.ok && stolen.reason === "not_found" && failedRead?.fill === "failed" && tryTwo.ok && !tryTwo.repeat &&
        v2Fills.map((f) => f.status).join(",") === "failed,queued",
      "Another user can't extend it; a failed fill can be tried again",
      v2Fills.map((f) => f.status).join(" → "),
    );

    // Downloads: named like the studio names the ad; nothing for what isn't there or isn't yours.
    const v2Edit = await queueEdit(personal(user), { chatId: chat.chatId, adId: ad1, action: "edit", text: "warmer light", idempotencyKey: randomUUID(), limit: NO_LIMIT });
    if (v2Edit.ok) {
      await claim(user, v2Edit.jobIds[0]);
      await complete(user, v2Edit.jobIds[0], stored(v2Edit.jobIds[0]));
    }
    const named = await getDownload(user, ad1, "4:5");
    const namedEdit = v2Edit.ok ? await getDownload(user, v2Edit.jobIds[0], "1:1") : null;
    const wideReady = await getDownload(user, ad1, "16:9");
    const wideMissing = await getDownload(user, ad2, "16:9");
    const noDownloads = [
      await getDownload(other, ad1, "4:5"),
      await getDownload(user, job.id, "4:5"),
      await getDownload(user, "not-a-uuid", "4:5"),
      await getDownload(user, randomUUID(), "4:5"),
    ];
    report(
      (named?.includes("/fl_attachment:cold-brew-on-marble-ad-1-v1-4x5,q_auto/") ?? false) &&
        (namedEdit?.includes("fl_attachment:cold-brew-on-marble-ad-1-v2-1x1,") ?? false) &&
        (wideReady?.includes(`/generations/${job.id}.jpg`) ?? false) && wideMissing === null && noDownloads.every((url) => url === null),
      "Downloads are named like the studio (ad-1-v1, ad-1-v2), 16:9 only after its fill; another user's, a fill's and a bad id get none",
      named?.match(/fl_attachment:([a-z0-9-]+)/)?.[1] ?? "no name",
    );

    // Plan 12: standard (Free) and HD (Pro's hd_download) download sizes are different crops.
    const hd = await getDownload(user, ad1, "4:5", true);
    const hdWide = await getDownload(user, ad1, "16:9", true);
    report(
      (named?.includes("c_fill,g_auto,w_1080,h_1350") ?? false) && (hd?.includes("c_fill,g_auto,w_1536,h_1920") ?? false) &&
        (wideReady?.includes("w_1280,h_720") ?? false) && (hdWide?.includes("w_1920,h_1080") ?? false),
      "Downloads are 1080×1350 and 1280×720 by default, 1536×1920 and 1920×1080 in HD",
      `standard ${named?.match(/w_\d+,h_\d+/)?.[0]}, hd ${hd?.match(/w_\d+,h_\d+/)?.[0]}`,
    );

    const cleared = await saveHeadline(user, chat.chatId, ad1, null);
    const plain = (await adsOf(chat.chatId)).find((ad) => ad.id === ad1);
    report(cleared.ok && plain?.headline === null && !(plain.formats?.["4:5"].url.includes("l_text:") ?? true), "Clearing the headline removes the text layer", "headline null");
  } finally {
    await cleanup([user, other]);
  }
}

/** Plan 12: Free lists chats active in the last 30 days; full_history lists every chat. Nothing is deleted. */
async function history() {
  const user = `user_check_history_${randomUUID()}`;
  try {
    await prisma.user.create({ data: { id: user } });
    await prisma.workspace.create({ data: { id: user, kind: "personal" } });
    const now = new Date();
    const old = await prisma.chat.create({ data: { workspaceId: user, userId: user, title: "Old chat", updatedAt: new Date(now.getTime() - 31 * 86_400_000) } });
    const recent = await prisma.chat.create({ data: { workspaceId: user, userId: user, title: "Recent chat" } });
    const free = await listChats(user, historySince(entitlementsFrom(() => false, "personal"), now));
    const pro = await listChats(user, historySince(entitlementsFrom(() => true, "personal"), now));
    const stillThere = await getChat(user, old.id);
    report(
      free.length === 1 && free[0].id === recent.id && pro.length === 2 && stillThere?.id === old.id,
      "Free lists the last 30 days, full_history lists all, and an older chat still exists (for the notice)",
      `free ${free.map((c) => c.title).join(", ")}; pro ${pro.length} chats`,
    );
  } finally {
    await cleanup([user]);
  }
}

/** Plan & Billing's month list (plan 13): per UTC month, and only the caller's rows. */
async function monthlyRows() {
  const user = `user_check_months_${randomUUID()}`;
  const other = `user_check_months_other_${randomUUID()}`;
  try {
    await prisma.user.createMany({ data: [{ id: user }, { id: other }] });
    await prisma.workspace.createMany({ data: [{ id: user, kind: "personal" }, { id: other, kind: "personal" }] });
    await prisma.usageMonth.createMany({
      data: [
        { workspaceId: user, month: MONTH, used: 3 },
        { workspaceId: other, month: MONTH, used: 99 },
        { workspaceId: other, month: LAST_MONTH, used: 50 },
      ],
    });
    // A chat last month with no usage, and one this month.
    await prisma.chat.createMany({
      data: [
        { workspaceId: user, userId: user, title: "Last month", createdAt: new Date(LAST_MONTH.getTime() + 86_400_000) },
        { workspaceId: user, userId: user, title: "This month" },
        { workspaceId: other, userId: other, title: "Theirs" },
      ],
    });
    const rows = await monthlyHistory(user);
    const shape = rows.map((r) => `${r.month.toISOString().slice(0, 7)}:${r.used}/${r.chats}`).join(", ");
    const expected = `${MONTH.toISOString().slice(0, 7)}:3/1, ${LAST_MONTH.toISOString().slice(0, 7)}:0/1`;
    report(shape === expected, "Monthly history counts only the caller's months, newest first", shape);
    const stranger = await monthlyHistory(`check_${randomUUID()}`);
    report(stranger.length === 0, "A new account has no history", `${stranger.length} rows`);
  } finally {
    await cleanup([user, other]);
  }
}

/** Plan 14: a photo with a product insight saves -v3 prompts that name it; a repeat changes nothing. */
async function insightPrompts() {
  console.log("\nInsight prompts (plan 14):");
  const user = `user_check_insight_${randomUUID()}`;
  const id = randomUUID();
  const insight = cleanInsight({
    product: "amber glass perfume bottle with a gold cap",
    category: "beauty",
    colours: ["amber", "gold"],
    materials: ["glass"],
    lifestyleSetting: "a sunlit marble bathroom vanity",
    backdropColour: "deep coral",
    ideas: ["Summer beach", "Evening luxury", "Fresh botanical"],
  });
  const input = {
    photo: {
      publicId: `users/${user}/uploads/${id}`,
      cloudinaryAssetId: `check-${id}`,
      format: "jpg" as const,
      bytes: 1000,
      width: 100,
      height: 100,
      insight,
    },
    prompt: "summer",
    variations: 2,
    idempotencyKey: randomUUID(),
    limit: NO_LIMIT,
  };
  try {
    const first = await createChatWithPhoto(personal(user), input);
    if (!first.ok) throw new Error(`createChatWithPhoto: ${JSON.stringify(first)}`);
    const jobs = await prisma.generation.findMany({
      where: { userId: user },
      orderBy: { idempotencyKey: "asc" },
      select: { direction: true, prompt: true },
    });
    const expected = creativePrompts("summer", input.idempotencyKey, 2, insight);
    report(
      jobs.every((j, i) => j.direction === CREATIVE_KEY && j.prompt === expected[i]),
      "With an insight, jobs save creative prompts built from it",
      jobs.map((j) => j.direction).join(", "),
    );
    report(
      jobs.every((j) => j.prompt?.includes("amber glass perfume bottle with a gold cap") && j.prompt.includes("(amber and gold)")),
      "The prompts name the product and its colours",
      "product and colours present",
    );
    await createChatWithPhoto(personal(user), { ...input, photo: { ...input.photo, insight: null } });
    const again = await prisma.generation.findMany({ where: { userId: user }, orderBy: { idempotencyKey: "asc" }, select: { direction: true, prompt: true } });
    report(JSON.stringify(again) === JSON.stringify(jobs), "A repeat press (even without the insight) changes no saved prompt", `${again.length} jobs`);
  } finally {
    await cleanup([user]);
  }
}

/**
 * Plan 19: a team is a workspace its members share. Reads are by workspace, so every
 * teammate sees the team's chats and nobody else does; the composite (chatId, workspaceId)
 * keys refuse a row in another workspace's chat; a team and a person count separately.
 * Throwaway team and people, deleted at the end (workspaces first, then people).
 */
async function teams() {
  console.log("\nTeams (plan 19):");
  const tag = randomUUID().replaceAll("-", "");
  const team = `org_checkdb_${tag}`;
  const a = `user_checkdb_a_${tag}`;
  const b = `user_checkdb_b_${tag}`;
  const outsider = `user_checkdb_out_${tag}`;
  const inTeam = (userId: string): Caller => ({ userId, workspaceId: team, kind: "team" });
  const id = randomUUID();
  const photo = { publicId: `teams/${team}/uploads/${id}`, cloudinaryAssetId: `check-${id}`, format: "jpg" as const, bytes: 1000, width: 100, height: 100 };
  const used = async (workspaceId: string) =>
    (await prisma.usageMonth.findUnique({ where: { workspaceId_month: { workspaceId, month: MONTH } } }))?.used ?? 0;

  try {
    const made = await createChatWithPhoto(inTeam(a), { photo, prompt: "Team launch ad", variations: 2, idempotencyKey: randomUUID(), limit: NO_LIMIT });
    if (!made.ok) throw new Error(`createChatWithPhoto: ${JSON.stringify(made)}`);

    // (1) B, a teammate, lists the chat A started, opens it, and adds a round to it.
    const round = await queueRound(inTeam(b), { chatId: made.chatId, prompt: "Another angle", idempotencyKey: randomUUID(), limit: NO_LIMIT, maxVariations: 2, insight: null });
    const listed = await listChats(team);
    const opened = await getChat(team, made.chatId);
    const authors = opened?.messages.flatMap((m) => (m.role === "user" ? [m.authorId] : [])) ?? [];
    report(
      round.ok && listed.some((c) => c.id === made.chatId) && authors.join(",") === `${a},${b}`,
      "A teammate lists and opens a chat another member started, and adds a round to it",
      `round ${round.ok ? "queued" : JSON.stringify(round)}, senders ${authors.map((x) => (x === a ? "A" : x === b ? "B" : "?")).join(", ")}`,
    );

    // (2) The same chat from A's Personal workspace and from an outsider: not found.
    const fromPersonal = await getChat(a, made.chatId);
    const fromOutsider = await getChat(outsider, made.chatId);
    const personalList = await listChats(a);
    const outsiderRound = await queueRound(personal(outsider), { chatId: made.chatId, prompt: "Steal it", idempotencyKey: randomUUID(), limit: NO_LIMIT, maxVariations: 2, insight: null });
    report(
      fromPersonal === null && fromOutsider === null && personalList.length === 0 && !outsiderRound.ok && outsiderRound.reason === "not_found",
      "The team chat is not found from a member's Personal workspace or by an outsider",
      `personal ${fromPersonal === null ? "null" : "found"}, outsider ${fromOutsider === null ? "null" : "found"}, outsider's round ${outsiderRound.ok ? "queued" : outsiderRound.reason}`,
    );

    // (3) A row placed in the team's chat but owned by another workspace: refused by the key.
    // A's Personal workspace exists, so only the composite (chatId, workspaceId) key can refuse it.
    await prisma.workspace.createMany({ data: [{ id: a, kind: "personal" }], skipDuplicates: true });
    let mixed = "accepted";
    try {
      await prisma.message.create({
        data: { chatId: made.chatId, workspaceId: a, userId: a, action: "generate", text: "Sneaked in", idempotencyKey: randomUUID() },
      });
    } catch (error) {
      mixed = describe(error);
    }
    report(
      mixed.startsWith("P2003") && mixed.includes("Message_chatId_workspaceId_fkey"),
      "A message in the team's chat owned by another workspace is refused by the database",
      mixed,
    );

    // (4) The team's counter and A's Personal counter are separate rows.
    const teamBefore = await used(team);
    await prisma.$transaction((tx) => charge(tx, a, MONTH, 1, NO_LIMIT));
    const teamAfter = await used(team);
    const personalAfter = await used(a);
    report(
      teamBefore === 4 && teamAfter === 4 && personalAfter === 1,
      "A team's generations and a member's Personal ones are counted separately",
      `team ${teamBefore} → ${teamAfter} (two members' presses, one pool), A's Personal 0 → ${personalAfter}`,
    );

    // (5) A workspace's id must match its kind.
    let check = "accepted";
    try {
      await prisma.workspace.create({ data: { id: `user_checkdb_x_${tag}`, kind: "team" } });
    } catch (error) {
      check = describe(error);
    }
    report(check.includes("Workspace_id_matches_kind"), "A team named like a person is refused (Workspace_id_matches_kind)", check);
  } finally {
    await cleanup([team, a, b, outsider, `user_checkdb_x_${tag}`]);
  }
}

async function main() {
  await refusals();
  await cascade();
  await newChats();
  await jobs();
  await prompts();
  await insightPrompts();
  await edits();
  await fills();
  await ownership();
  await history();
  await monthlyRows();
  await teams();
  console.log(failures === 0 ? "\nAll checks passed." : `\n${failures} check(s) failed.`);
  process.exitCode = failures === 0 ? 0 : 1;
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
