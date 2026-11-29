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
import { adPrompt, directionFor, SENT_PROMPT_MAX } from "@/lib/actions/ad-direction";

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
    const input = { photo: photo(), prompt: "Perfume on white silk, soft morning light", variations: 2, idempotencyKey: key };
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

/**
 * Jobs (plan 07): queued with the chat, then moved only by compare-and-set. These use the
 * real `createChatWithPhoto` and `lib/jobs/transitions` against the database, with no
 * Cloudinary calls, as a throwaway user deleted at the end.
 */
async function jobs() {
  console.log("\nJobs (plan 07):");
  const user = `check_jobs_${randomUUID()}`;
  const other = `check_jobs_${randomUUID()}`;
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
    const first = await createChatWithPhoto(user, input);
    if (!first.ok) throw new Error(`createChatWithPhoto: ${JSON.stringify(first)}`);
    const queued = await prisma.generation.findMany({ where: { userId: user }, orderBy: [{ createdAt: "asc" }, { id: "asc" }] });
    const usage = await prisma.usageMonth.findUnique({ where: { userId_month: { userId: user, month: MONTH } } });
    report(
      first.jobIds.length === 2 && queued.length === 2 && queued.every((j) => j.status === "queued" && j.cost === 0) && usage?.used === 0,
      "Generate queues 2 jobs at cost 0 with the chat; usage doesn't move",
      `${queued.length} jobs ${queued.map((j) => `${j.status}/${j.cost}`).join(", ")}, used ${usage?.used}`,
    );

    const repeat = await createChatWithPhoto(user, input);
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
        userId: user,
        messageId: message.id,
        action: "generate",
        sourceAssetId: message.photoAssetId!,
        cost: 1,
        usageMonth: MONTH,
        idempotencyKey: `${input.idempotencyKey}:paid`,
      },
    });
    await prisma.usageMonth.update({ where: { userId_month: { userId: user, month: MONTH } }, data: { used: 1 } });
    await claim(user, paid.id);
    await Promise.all([fail(user, paid.id, "timed out"), fail(user, paid.id, "timed out")]);
    const refunded = await prisma.usageMonth.findUniqueOrThrow({ where: { userId_month: { userId: user, month: MONTH } } });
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
    await prisma.user.deleteMany({ where: { id: { in: [user, other] } } });
  }
}

function queuedLike(chatId: string, userId: string, message: { id: string; photoAssetId: string | null }) {
  return {
    chatId,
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
  const user = `check_prompts_${randomUUID()}`;
  const words = "  summer   perfume ad. ";
  const id = randomUUID();
  const input = {
    photo: { publicId: `users/${user}/uploads/${id}`, cloudinaryAssetId: `check-${id}`, format: "jpg" as const, bytes: 1000, width: 100, height: 100 },
    prompt: words,
    variations: 4,
    idempotencyKey: randomUUID(),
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
    const first = await createChatWithPhoto(user, input);
    if (!first.ok) throw new Error(`createChatWithPhoto: ${JSON.stringify(first)}`);
    const jobs = await saved();
    const expected = jobs.map((_, i) => adPrompt(words, directionFor(i + 1)));
    report(
      jobs.length === 4 && jobs.every((job, i) => job.prompt === expected[i] && job.direction === directionFor(i + 1).key),
      "Each job saves the exact prompt for its variation's direction",
      jobs.map((job) => `${job.idempotencyKey.split(":")[1]}=${job.direction} (${job.prompt?.length} chars)`).join(", "),
    );
    report(
      new Set(jobs.map((job) => job.prompt)).size === 4 && new Set(jobs.map((job) => job.direction)).size === 4,
      "Four variations get four different prompts and directions",
      "4 distinct",
    );
    report(
      jobs.every((job) => job.prompt?.startsWith("Advertising photograph of the product in [1].") && job.prompt.includes("Brief: summer perfume ad.")),
      "Every prompt starts with the frame and carries the user's words, tidied",
      "Brief: summer perfume ad.",
    );

    await createChatWithPhoto(user, input);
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
    await prisma.user.deleteMany({ where: { id: user } });
  }
}

async function main() {
  await refusals();
  await cascade();
  await newChats();
  await jobs();
  await prompts();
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
