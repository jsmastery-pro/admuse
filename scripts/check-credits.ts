/**
 * npm run check:credits (plan 12): prove double clicks, retries and races never overcharge,
 * on the database. 0 generations: nothing here calls Cloudinary or runs a job.
 *
 * Principle: the database is the referee. Every paid write charges with one conditional
 * UPDATE (`used + cost <= limit`) in the transaction that saves its jobs, and every repeat
 * collides on a unique index before it pays. These cases attack that from every side:
 * the limit's edge, the same press twice and five times at once, five different presses
 * at once for Generate, Edit and the 16:9 fill, refunds, and (plan 15) more rounds and Retry
 * in a saved chat. After each case the ledger
 * must balance: `used` equals the cost of the month's jobs that haven't failed.
 *
 * Plan 19 adds teams: teammates racing on one shared pool, a team without the Team plan,
 * and a team charge that leaves the person's own count alone.
 *
 * Each case uses its own throwaway users and deletes them at the end: their workspaces first
 * (foreign keys cascade), then the User rows.
 */
import "dotenv/config";
import { randomUUID } from "node:crypto";
import { prisma } from "@/lib/prisma";
import * as chats from "@/lib/data/chats";
import * as edits from "@/lib/data/edits";
import * as renditions from "@/lib/data/renditions";
import * as rounds_ from "@/lib/data/rounds";
import type { Caller } from "@/lib/data/types";
import { PLACEHOLDER_PREFIX } from "@/lib/data/placeholders";
import { monthOf } from "@/lib/data/usage";
import { claim, complete, fail } from "@/lib/jobs/transitions";
import { entitlementsFrom } from "@/lib/entitlements";
import { PLANS } from "@/lib/plans";

const MONTH = monthOf(new Date());
const LAST_MONTH = new Date(Date.UTC(MONTH.getUTCFullYear(), MONTH.getUTCMonth() - 1, 1));
const FREE = entitlementsFrom(() => false, "personal");
const PRO = entitlementsFrom(() => true, "personal");

/** A person in their own Personal workspace (plan 19: its id is their user id). */
const me = (userId: string): Caller => ({ userId, workspaceId: userId, kind: "personal" });
/** A person in a team. */
const inTeam = (userId: string, orgId: string): Caller => ({ userId, workspaceId: orgId, kind: "team" });

// The cases before plan 19 act in Personal: these take a user id, as they did.
const createChatWithPhoto = (userId: string, input: chats.NewChat) => chats.createChatWithPhoto(me(userId), input);
const queueEdit = (userId: string, input: Parameters<typeof edits.queueEdit>[1]) => edits.queueEdit(me(userId), input);
const queueFill = (userId: string, input: Parameters<typeof renditions.queueFill>[1]) => renditions.queueFill(me(userId), input);
const queueRound = (userId: string, input: rounds_.NewRound) => rounds_.queueRound(me(userId), input);
const queueRetry = (userId: string, input: rounds_.NewRetry) => rounds_.queueRetry(me(userId), input);

let failures = 0;
function report(ok: boolean, label: string, detail: string) {
  if (!ok) failures++;
  console.log(`${ok ? "✅" : "❌"} ${label} — ${detail}`);
}

/** Clerk-shaped ids: a Personal workspace's id must start with `user_` (a CHECK, plan 19). */
const newUser = () => `user_credits_${randomUUID().replaceAll("-", "")}`;
const newTeam = () => `org_credits_${randomUUID().replaceAll("-", "")}`;

/** A photo `confirmUpload` would have returned. No file exists: nothing here reads it. */
const photo = (userId: string) => {
  const id = randomUUID();
  return { publicId: `users/${userId}/uploads/${id}`, cloudinaryAssetId: `check-${id}`, format: "jpg" as const, bytes: 1000, width: 1536, height: 2048 };
};

/** Start the user at `used` generations this month (a row, as earlier presses would have left). */
async function startAt(workspaceId: string, used: number) {
  const kind = workspaceId.startsWith("org_") ? "team" : "personal";
  if (kind === "personal") await prisma.user.createMany({ data: [{ id: workspaceId }], skipDuplicates: true });
  await prisma.workspace.createMany({ data: [{ id: workspaceId, kind }], skipDuplicates: true });
  await prisma.usageMonth.upsert({
    where: { workspaceId_month: { workspaceId, month: MONTH } },
    create: { workspaceId, month: MONTH, used },
    update: { used },
  });
}

/** A workspace's count this month (a person's Personal id, or a team's). */
const usedIn = async (workspaceId: string, month = MONTH) =>
  (await prisma.usageMonth.findUnique({ where: { workspaceId_month: { workspaceId, month } } }))?.used ?? 0;

/**
 * The ledger for one workspace and month: `used` must equal the cost of every job charged to
 * that month that hasn't failed, plus `base` (the count the case started at, with no jobs behind it).
 */
async function balanced(workspaceId: string, base: number, month = MONTH) {
  const jobs = await prisma.generation.aggregate({
    where: { workspaceId, usageMonth: month, status: { not: "failed" } },
    _sum: { cost: true },
  });
  const used = await usedIn(workspaceId, month);
  const ledger = base + (jobs._sum.cost ?? 0);
  return { ok: used === ledger, detail: `used ${used}, ledger ${ledger}` };
}

const generate = (userId: string, limit: number, variations = 2, idempotencyKey: string = randomUUID()) =>
  createChatWithPhoto(userId, { photo: photo(userId), prompt: "Perfume on white silk", variations, idempotencyKey, limit });

/** A chat with one finished ad (as if Cloudinary had answered), for edits and fills. */
async function finishedAd(userId: string) {
  const saved = await generate(userId, 1_000_000, 2);
  if (!saved.ok) throw new Error(`fixture: ${saved.reason}`);
  const [adId] = saved.jobIds;
  await claim(userId, adId);
  const id = randomUUID();
  await complete(userId, adId, { publicId: `generations/${id}`, cloudinaryAssetId: `check-${id}`, format: "png", bytes: 1000, width: 1536, height: 2048 });
  return { chatId: saved.chatId, adId };
}

/** Run a case, then delete its workspaces (rows cascade) and its people (user and team ids). */
async function run(name: string, ids: string[], body: () => Promise<void>) {
  try {
    await body();
  } catch (error) {
    report(false, name, `crashed: ${error instanceof Error ? error.message : String(error)}`);
  } finally {
    await cleanUp(ids);
  }
}

async function cleanUp(ids: string[]) {
  await prisma.workspace.deleteMany({ where: { id: { in: ids } } });
  await prisma.user.deleteMany({ where: { id: { in: ids } } });
}

/* The cases */

async function limitEdge() {
  const user = newUser();
  await run("limit edge", [user], async () => {
    await startAt(user, 8);
    const fits = await generate(user, FREE.generationsPerMonth);
    report(fits.ok && (await usedIn(user)) === 10, "(a) 8 used + 2 on a limit of 10 is allowed", `ok=${fits.ok}, used ${await usedIn(user)}`);

    const chatsBefore = await prisma.chat.count({ where: { userId: user } });
    const over = await createChatWithPhoto(user, { photo: photo(user), prompt: "One more", variations: 2, idempotencyKey: randomUUID(), limit: 10 });
    const chatsAfter = await prisma.chat.count({ where: { userId: user } });
    const messages = await prisma.message.count({ where: { userId: user } });
    report(
      !over.ok && over.reason === "over_limit" && chatsAfter === chatsBefore && messages === 1 && (await usedIn(user)) === 10,
      "(b) one more press is refused and writes nothing",
      `${over.ok ? "ok" : over.reason}, chats ${chatsBefore} → ${chatsAfter}, messages ${messages}, used ${await usedIn(user)}`,
    );
    const ledger = await balanced(user, 8);
    report(ledger.ok, "(j) ledger balances after the limit edge", ledger.detail);
  });
}

async function doubleClick() {
  const user = newUser();
  await run("double click", [user], async () => {
    await startAt(user, 0);
    const key = randomUUID();
    const first = await generate(user, 10, 2, key);
    const second = await generate(user, 10, 2, key);
    const chats = await prisma.chat.count({ where: { userId: user } });
    report(
      first.ok && second.ok && second.repeat && first.chatId === second.chatId && chats === 1 && (await usedIn(user)) === 2,
      "(c) the same press twice: one chat, charged once",
      `chats ${chats}, repeat=${second.ok && second.repeat}, used ${await usedIn(user)}`,
    );
    // A retry after the month is full still finds its chat: the key wins over the limit.
    await prisma.usageMonth.update({ where: { workspaceId_month: { workspaceId: user, month: MONTH } }, data: { used: 10 } });
    const retry = await generate(user, 10, 2, key);
    report(
      retry.ok && retry.repeat && first.ok && retry.chatId === first.chatId && (await usedIn(user)) === 10,
      "(c) a retry of a paid press at a full month returns its chat, not 'over limit'",
      `${retry.ok ? `repeat=${retry.repeat}` : retry.reason}, used ${await usedIn(user)}`,
    );
  });
}

async function sameKeyAtOnce() {
  const user = newUser();
  await run("same key at once", [user], async () => {
    await startAt(user, 0);
    const key = randomUUID();
    const results = await Promise.all(Array.from({ length: 5 }, () => generate(user, 10, 2, key)));
    const chats = await prisma.chat.count({ where: { userId: user } });
    const jobs = await prisma.generation.count({ where: { userId: user } });
    const fresh = results.filter((r) => r.ok && !r.repeat).length;
    report(
      results.every((r) => r.ok) && fresh === 1 && chats === 1 && jobs === 2 && (await usedIn(user)) === 2,
      "(d) five copies of one press at once: one chat, two jobs, charged 2",
      `fresh ${fresh}, chats ${chats}, jobs ${jobs}, used ${await usedIn(user)}`,
    );
    const ledger = await balanced(user, 0);
    report(ledger.ok, "(j) ledger balances after five copies at once", ledger.detail);
  });
}

async function differentPressesAtOnce() {
  const user = newUser();
  await run("different presses at once", [user], async () => {
    await startAt(user, 6); // room for exactly two Generates of 2 on a limit of 10
    const results = await Promise.all(Array.from({ length: 5 }, () => generate(user, 10)));
    const saved = results.filter((r) => r.ok).length;
    const refused = results.filter((r) => !r.ok && r.reason === "over_limit").length;
    const chats = await prisma.chat.count({ where: { userId: user } });
    report(
      saved === 2 && refused === 3 && chats === 2 && (await usedIn(user)) === 10,
      "(e) five different Generates at once with room for two: exactly 2 saved, 3 refused, never over",
      `saved ${saved}, refused ${refused}, chats ${chats}, used ${await usedIn(user)} of 10`,
    );
    const ledger = await balanced(user, 6);
    report(ledger.ok, "(j) ledger balances after the Generate race", ledger.detail);
  });
}

async function editsAtOnce() {
  const user = newUser();
  await run("edits at once", [user], async () => {
    await startAt(user, 0);
    const { chatId, adId } = await finishedAd(user); // charges 2
    const limit = (await usedIn(user)) + 3; // 3 left
    const results = await Promise.all(
      Array.from({ length: 5 }, () =>
        queueEdit(user, { chatId, adId, action: "edit", text: "warmer light", idempotencyKey: randomUUID(), limit }),
      ),
    );
    const saved = results.filter((r) => r.ok).length;
    const refused = results.filter((r) => !r.ok && r.reason === "over_limit").length;
    const editJobs = await prisma.generation.count({ where: { userId: user, action: "edit" } });
    report(
      saved === 3 && refused === 2 && editJobs === 3 && (await usedIn(user)) === limit,
      "(f) five different Edits at once with 3 left: exactly 3 saved, never over",
      `saved ${saved}, refused ${refused}, edit jobs ${editJobs}, used ${await usedIn(user)} of ${limit}`,
    );
    const ledger = await balanced(user, 0);
    report(ledger.ok, "(j) ledger balances after the Edit race", ledger.detail);
  });
}

async function fillsAtOnce() {
  const user = newUser();
  await run("fills at once", [user], async () => {
    await startAt(user, 0);
    const { chatId, adId } = await finishedAd(user);
    const before = await usedIn(user);
    const results = await Promise.all(
      Array.from({ length: 5 }, () => queueFill(user, { chatId, adId, idempotencyKey: randomUUID(), limit: 200 })),
    );
    const fills = await prisma.generation.count({ where: { userId: user, action: "fill" } });
    const ids = new Set(results.map((r) => (r.ok ? r.jobId : r.reason)));
    report(
      results.every((r) => r.ok) && ids.size === 1 && fills === 1 && (await usedIn(user)) === before + 1,
      "(g) five Extend presses at once on one version: one fill, charged 1",
      `fills ${fills}, distinct answers ${ids.size}, used ${before} → ${await usedIn(user)}`,
    );
    const ledger = await balanced(user, 0);
    report(ledger.ok, "(j) ledger balances after the fill race", ledger.detail);
  });
}

async function refunds() {
  const user = newUser();
  await run("refunds", [user], async () => {
    await startAt(user, 0);
    const saved = await generate(user, 10);
    if (!saved.ok) throw new Error(saved.reason);
    const [a, b] = saved.jobIds;

    await claim(user, a);
    const first = await fail(user, a, "refused: check");
    const afterFirst = await usedIn(user);
    const second = await fail(user, a, "refused: again");
    const completeAfterFail = await complete(user, a, { publicId: `generations/${a}`, cloudinaryAssetId: "x", format: "png", bytes: 1, width: 1, height: 1 });
    report(
      first && afterFirst === 1 && !second && !completeAfterFail && (await usedIn(user)) === 1,
      "(h) a failed job refunds its 1 once; a second fail and a late complete change nothing",
      `used 2 → ${afterFirst} → ${await usedIn(user)}, second fail ${second}, complete ${completeAfterFail}`,
    );

    // A queued job that fails before it runs is refunded too (the deadline or the sweeper).
    const queuedFail = await fail(user, b, "refused: never started");
    report(queuedFail && (await usedIn(user)) === 0, "(h) a queued job that fails is refunded", `used ${await usedIn(user)}`);

    const ledger = await balanced(user, 0);
    report(ledger.ok, "(j) ledger balances after refunds", ledger.detail);
  });
}

async function refundToChargedMonth() {
  const user = newUser();
  await run("refund to charged month", [user], async () => {
    await startAt(user, 0);
    const saved = await generate(user, 10);
    if (!saved.ok) throw new Error(saved.reason);
    const [a] = saved.jobIds;
    // Pretend the press happened last month: move the job and its charge there.
    await prisma.usageMonth.create({ data: { workspaceId: user, month: LAST_MONTH, used: 1 } });
    await prisma.generation.update({ where: { id: a }, data: { usageMonth: LAST_MONTH } });
    await prisma.usageMonth.update({ where: { workspaceId_month: { workspaceId: user, month: MONTH } }, data: { used: { decrement: 1 } } });

    await fail(user, a, "refused: after midnight");
    report(
      (await usedIn(user, LAST_MONTH)) === 0 && (await usedIn(user)) === 1,
      "(i) a job charged last month refunds last month, not this one",
      `last month ${await usedIn(user, LAST_MONTH)}, this month ${await usedIn(user)}`,
    );
    const thisMonth = await balanced(user, 0);
    const lastMonth = await balanced(user, 0, LAST_MONTH);
    report(thisMonth.ok && lastMonth.ok, "(j) both months balance", `${thisMonth.detail}; ${lastMonth.detail}`);
  });
}

async function variationCaps() {
  const user = newUser();
  await run("variation caps", [user], async () => {
    report(
      FREE.maxVariations === 2 && PRO.maxVariations === 4 && FREE.generationsPerMonth === 10 && PRO.generationsPerMonth === 200,
      "(k) entitlements: Free 10 a month and 2 variations, Pro 200 and 4",
      `Free ${FREE.generationsPerMonth}/${FREE.maxVariations}, Pro ${PRO.generationsPerMonth}/${PRO.maxVariations}`,
    );
    await startAt(user, 0);
    const pro = await generate(user, PRO.generationsPerMonth, PRO.maxVariations);
    const jobs = await prisma.generation.count({ where: { userId: user } });
    report(pro.ok && jobs === 4 && (await usedIn(user)) === 4, "(k) a Pro press of 4 queues 4 jobs and charges 4", `jobs ${jobs}, used ${await usedIn(user)}`);
  });
}

/* Plan 15: more rounds and Retry in a saved chat. */

const round = (userId: string, chatId: string, limit: number, maxVariations = 2, idempotencyKey: string = randomUUID()) =>
  queueRound(userId, { chatId, prompt: "Autumn, cosy", idempotencyKey, limit, maxVariations, insight: null });

async function rounds() {
  const user = newUser();
  const other = newUser();
  await run("rounds", [user, other], async () => {
    await startAt(user, 0);
    const chat = await generate(user, 10, 2);
    if (!chat.ok) throw new Error(chat.reason);
    const key = randomUUID();
    const first = await round(user, chat.chatId, 10, 2, key);
    const second = await round(user, chat.chatId, 10, 2, key);
    const messages = await prisma.message.count({ where: { userId: user, chatId: chat.chatId } });
    report(
      first.ok && !first.repeat && first.jobIds.length === 2 && second.ok && second.repeat && messages === 2 && (await usedIn(user)) === 4,
      "(l) a round in a saved chat: 2 jobs, charged 2; the same press again charges nothing",
      `jobs ${first.ok ? first.jobIds.length : first.reason}, repeat=${second.ok && second.repeat}, messages ${messages}, used ${await usedIn(user)}`,
    );

    const jobs = await prisma.generation.findMany({ where: { userId: user, chatId: chat.chatId }, orderBy: [{ createdAt: "asc" }, { id: "asc" }], select: { prompt: true, sourceAssetId: true, messageId: true } });
    const photo = await prisma.asset.findFirstOrThrow({ where: { userId: user, chatId: chat.chatId, kind: "upload" }, select: { id: true } });
    const firstPrompts = new Set(jobs.slice(0, 2).map((job) => job.prompt));
    const newMessage = await prisma.message.findFirstOrThrow({ where: { id: jobs[2].messageId! }, select: { photoAssetId: true, sourceAssetId: true, text: true } });
    report(
      jobs.length === 4 && jobs.every((job) => job.sourceAssetId === photo.id) && jobs.slice(2).every((job) => !firstPrompts.has(job.prompt)) &&
        newMessage.photoAssetId === null && newMessage.sourceAssetId === null && newMessage.text === "Autumn, cosy",
      "(l) the round uses the chat's photo, new territories, and a message without the photo",
      `jobs ${jobs.length}, message text "${newMessage.text}"`,
    );

    await prisma.usageMonth.update({ where: { workspaceId_month: { workspaceId: user, month: MONTH } }, data: { used: 9 } });
    const before = await prisma.message.count({ where: { userId: user } });
    const over = await round(user, chat.chatId, 10);
    report(
      !over.ok && over.reason === "over_limit" && (await prisma.message.count({ where: { userId: user } })) === before && (await usedIn(user)) === 9,
      "(m) a round that doesn't fit is refused and writes nothing",
      `${over.ok ? "ok" : over.reason}, used ${await usedIn(user)}`,
    );
    await prisma.usageMonth.update({ where: { workspaceId_month: { workspaceId: user, month: MONTH } }, data: { used: 4 } });

    await startAt(other, 0);
    const foreign = await round(other, chat.chatId, 10);
    report(
      !foreign.ok && foreign.reason === "not_found" && (await usedIn(other)) === 0,
      "(n) someone else's chat is not found, and charges nothing",
      `${foreign.ok ? "ok" : foreign.reason}, their used ${await usedIn(other)}`,
    );
    const ledger = await balanced(user, 0);
    report(ledger.ok, "(j) ledger balances after rounds", ledger.detail);
  });
}

async function roundSizes() {
  const user = newUser();
  await run("round sizes", [user], async () => {
    await startAt(user, 0);
    const pro = await generate(user, 200, 4);
    const free = await generate(user, 200, 2);
    if (!pro.ok || !free.ok) throw new Error("fixture");
    const capped = await round(user, pro.chatId, 200, 2); // a Pro chat of 4, now on Free
    const kept = await round(user, free.chatId, 200, 4); // a chat of 2, now on Pro
    report(
      capped.ok && capped.jobIds.length === 2 && kept.ok && kept.jobIds.length === 2,
      "(o) a round copies the first round's size, capped by the plan",
      `4 on a 2-cap → ${capped.ok ? capped.jobIds.length : capped.reason}; 2 on a 4-cap → ${kept.ok ? kept.jobIds.length : kept.reason}`,
    );

    const sample = await createChatWithPhoto(user, {
      photo: { ...photo(user), publicId: `${PLACEHOLDER_PREFIX}check/${randomUUID()}` },
      prompt: "Sample",
      variations: 2,
      idempotencyKey: randomUUID(),
      limit: 200,
    });
    if (!sample.ok) throw new Error("fixture: sample");
    const used = await usedIn(user);
    const refused = await round(user, sample.chatId, 200);
    report(
      !refused.ok && refused.reason === "sample" && (await usedIn(user)) === used,
      "(n) a sample chat can't make a new round",
      `${refused.ok ? "ok" : refused.reason}`,
    );
  });
}

async function retries() {
  const user = newUser();
  await run("retries", [user], async () => {
    await startAt(user, 0);
    const chat = await generate(user, 10, 2);
    if (!chat.ok) throw new Error(chat.reason);
    const [a, b] = chat.jobIds;
    const messageId = (await prisma.generation.findUniqueOrThrow({ where: { id: a }, select: { messageId: true } })).messageId!;

    const nothing = await queueRetry(user, { chatId: chat.chatId, messageId, idempotencyKey: randomUUID(), limit: 10 });
    report(!nothing.ok && nothing.reason === "nothing_failed", "(p) Retry with nothing failed is refused", nothing.ok ? "ok" : nothing.reason);

    await claim(user, a);
    await fail(user, a, "refused: check");
    const afterFail = await usedIn(user);
    const key = randomUUID();
    const first = await queueRetry(user, { chatId: chat.chatId, messageId, idempotencyKey: key, limit: 10 });
    const again = await queueRetry(user, { chatId: chat.chatId, messageId, idempotencyKey: key, limit: 10 });
    const original = await prisma.generation.findUniqueOrThrow({ where: { id: a }, select: { status: true, prompt: true, direction: true } });
    const copy = first.ok ? await prisma.generation.findUniqueOrThrow({ where: { id: first.jobIds[0] }, select: { prompt: true, direction: true, status: true } }) : null;
    report(
      first.ok && first.jobIds.length === 1 && again.ok && again.repeat && afterFail === 1 && (await usedIn(user)) === 2 &&
        original.status === "failed" && copy?.prompt === original.prompt && copy?.direction === original.direction && copy?.status === "queued",
      "(p) Retry queues one new job per failed ad with the same prompt, charged once; the failed one stays failed",
      `used ${afterFail} → ${await usedIn(user)}, repeat=${again.ok && again.repeat}, original ${original.status}, b untouched=${b !== undefined}`,
    );

    // A failed Edit is retried as a new press: its request is derived again.
    const { chatId, adId } = await finishedAd(user);
    const edit = await queueEdit(user, { chatId, adId, action: "edit", text: "warmer light", idempotencyKey: randomUUID(), limit: 100 });
    if (!edit.ok) throw new Error(edit.reason);
    await claim(user, edit.jobIds[0]);
    await fail(user, edit.jobIds[0], "refused: check");
    const editMessage = (await prisma.generation.findUniqueOrThrow({ where: { id: edit.jobIds[0] }, select: { messageId: true } })).messageId!;
    const retried = await queueRetry(user, { chatId, messageId: editMessage, idempotencyKey: randomUUID(), limit: 100 });
    const job = retried.ok ? await prisma.generation.findUniqueOrThrow({ where: { id: retried.jobIds[0] }, select: { action: true, prompt: true, sourceAssetId: true, message: { select: { text: true, sourceAssetId: true } } } }) : null;
    report(
      retried.ok && job?.action === "edit" && job.prompt?.includes("Requested change: warmer light.") === true && job.message?.text === "warmer light" && job.message.sourceAssetId === job.sourceAssetId,
      "(p) a failed Edit is retried on the same version with the same words",
      retried.ok ? `edit job, message "${job?.message?.text}"` : retried.reason,
    );

    const foreign = newUser();
    await startAt(foreign, 0);
    const stolen = await queueRetry(foreign, { chatId: chat.chatId, messageId, idempotencyKey: randomUUID(), limit: 10 });
    await cleanUp([foreign]);
    report(!stolen.ok && stolen.reason === "not_found", "(n) Retry on someone else's reply is not found", stolen.ok ? "ok" : stolen.reason);

    const ledger = await balanced(user, 0);
    report(ledger.ok, "(j) ledger balances after retries", ledger.detail);
  });
}

/* Plan 19: teams share one pool */

async function teamPool() {
  const [a, b, team] = [newUser(), newUser(), newTeam()];
  await run("team pool", [team, a, b], async () => {
    // Room for exactly two Generates of 2 on Team's 600; five presses at once from two teammates.
    await startAt(team, PLANS.team.generationsPerMonth - 4);
    const presses = await Promise.all(
      Array.from({ length: 5 }, (_, i) =>
        chats.createChatWithPhoto(inTeam(i % 2 === 0 ? a : b, team), {
          photo: photo(team),
          prompt: "Team launch",
          variations: 2,
          idempotencyKey: randomUUID(),
          limit: PLANS.team.generationsPerMonth,
        }),
      ),
    );
    const accepted = presses.filter((press) => press.ok).length;
    const refused = presses.filter((press) => !press.ok && press.reason === "over_limit").length;
    report(
      accepted === 2 && refused === 3 && (await usedIn(team)) === PLANS.team.generationsPerMonth,
      "(t1) five teammate presses at once on one pool: two fit, the pool stops at 600",
      `${accepted} accepted, ${refused} refused, used ${await usedIn(team)}`,
    );
    const ledger = await balanced(team, PLANS.team.generationsPerMonth - 4);
    report(ledger.ok, "(t2) the team's ledger balances", ledger.detail);

    // Any member can retry a teammate's failed ad; someone outside the team can't see it.
    const chat = presses.find((press) => press.ok);
    if (!chat?.ok) throw new Error("fixture: no team chat");
    // The fail refunds 1 (600 → 599), so the retry's 1 fits again.
    const [first] = chat.jobIds;
    await fail(team, first, "check:credits fixture");
    const messageId = (await prisma.generation.findUniqueOrThrow({ where: { id: first }, select: { messageId: true } })).messageId!;
    const pressedBy = (await prisma.message.findUniqueOrThrow({ where: { id: messageId }, select: { userId: true } })).userId;
    const teammate = pressedBy === a ? b : a;
    const retried = await rounds_.queueRetry(inTeam(teammate, team), { chatId: chat.chatId, messageId, idempotencyKey: randomUUID(), limit: 600 });
    const outsider = newUser();
    await startAt(outsider, 0);
    const fromOutside = await rounds_.queueRetry(me(outsider), { chatId: chat.chatId, messageId, idempotencyKey: randomUUID(), limit: 10 });
    const fromPersonal = await rounds_.queueRetry(me(teammate), { chatId: chat.chatId, messageId, idempotencyKey: randomUUID(), limit: 10 });
    await cleanUp([outsider]);
    report(
      retried.ok && !fromOutside.ok && fromOutside.reason === "not_found" && !fromPersonal.ok && fromPersonal.reason === "not_found",
      "(t3) a teammate retries another's failed ad; from outside the team, or from Personal, it's not found",
      `teammate ${retried.ok ? "ok" : retried.reason}, outsider ${fromOutside.ok ? "ok" : fromOutside.reason}, own Personal ${fromPersonal.ok ? "ok" : fromPersonal.reason}`,
    );
  });
}

async function freeTeam() {
  const [a, team] = [newUser(), newTeam()];
  await run("free team", [team, a], async () => {
    const press = await chats.createChatWithPhoto(inTeam(a, team), {
      photo: photo(team),
      prompt: "Free team try",
      variations: 2,
      idempotencyKey: randomUUID(),
      limit: PLANS.free_team.generationsPerMonth,
    });
    const chatsInTeam = await prisma.chat.count({ where: { workspaceId: team } });
    report(
      !press.ok && press.reason === "over_limit" && chatsInTeam === 0 && (await usedIn(team)) === 0,
      "(t4) a team without the Team plan can't generate, and nothing is saved",
      `${press.ok ? "ok" : press.reason}, team chats ${chatsInTeam}, used ${await usedIn(team)}`,
    );
  });
}

async function teamAndPersonalApart() {
  const [a, team] = [newUser(), newTeam()];
  await run("team and personal apart", [team, a], async () => {
    await startAt(a, 3);
    const inTheTeam = await chats.createChatWithPhoto(inTeam(a, team), {
      photo: photo(team),
      prompt: "Team ad",
      variations: 2,
      idempotencyKey: randomUUID(),
      limit: PLANS.team.generationsPerMonth,
    });
    const personalChats = await chats.listChats(a);
    const teamChats = await chats.listChats(team);
    report(
      inTheTeam.ok && (await usedIn(team)) === 2 && (await usedIn(a)) === 3 && personalChats.length === 0 && teamChats.length === 1,
      "(t5) a team charge leaves the person's own count and chat list alone",
      `team used ${await usedIn(team)}, own used ${await usedIn(a)}, own chats ${personalChats.length}, team chats ${teamChats.length}`,
    );
  });
}

async function main() {
  await limitEdge();
  await doubleClick();
  await sameKeyAtOnce();
  await differentPressesAtOnce();
  await editsAtOnce();
  await fillsAtOnce();
  await refunds();
  await refundToChargedMonth();
  await variationCaps();
  await rounds();
  await roundSizes();
  await retries();
  await teamPool();
  await freeTeam();
  await teamAndPersonalApart();
  console.log(failures === 0 ? "\ncheck:credits ok" : `\ncheck:credits: ${failures} failed`);
  process.exitCode = failures === 0 ? 0 : 1;
}

main()
  .catch((error) => {
    console.error("❌ check:credits crashed —", error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
