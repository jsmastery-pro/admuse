"use server";

/**
 * The studio's server actions: new chat (plan 06), edits and selection (plan 09),
 * headlines and the 16:9 fill (plan 10), more ads and Retry in a saved chat (plan 15).
 * Server actions are public endpoints: each
 * one checks the user first, validates its input, then scopes everything by the workspace
 * the session is in (plan 19: Personal or the active team; never from the input).
 * `npm run check:auth` proves the first part.
 *
 * Paid actions (plan 12) read the caller's plan with `getEntitlements()` on every call and
 * pass its limit to the data layer, which charges in the same transaction as the jobs.
 */
import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { z } from "zod";
import { getEntitlements, requireWorkspace } from "@/lib/auth";
import { confirmUpload, signUpload, type SignedUpload } from "@/lib/cloudinary/uploads";
import { ensureInsight } from "@/lib/cloudinary/vision";
import { createChatWithPhoto } from "@/lib/data/chats";
import { queueEdit, saveHeadline, selectAd as saveSelection } from "@/lib/data/edits";
import { queueFill } from "@/lib/data/renditions";
import { chatPhoto, queueRetry, queueRound } from "@/lib/data/rounds";
import { EDIT_ACTIONS, hasUsableWords } from "@/lib/actions/edit";
import { runJobs } from "@/lib/jobs/run";
import type { Entitlements } from "@/lib/entitlements";
import { PLANS } from "@/lib/plans";
import { checkHeadline, cleanHeadline, PROMPT_MAX } from "@/lib/validation";
import { cleanBrief } from "@/lib/actions/ad-direction";

/**
 * Sign one photo upload for the caller. The server picks every parameter, including
 * the path under the active workspace's folder; the browser only adds the file.
 */
export async function startUpload(): Promise<SignedUpload> {
  const { workspaceId } = await requireWorkspace();
  return signUpload(workspaceId);
}

const DescribeInput = z.object({ publicId: z.string().min(1).max(255) });

/** What the studio shows about a photo: what it is, and three one-tap brief ideas. */
export type PhotoInsightView = { product: string; ideas: string[] };

/**
 * Read the caller's freshly uploaded photo with Cloudinary AI Vision (plan 14), once:
 * the answer is cached on the photo, so a repeat (or Generate later) makes no new call.
 * `confirmUpload` refuses another workspace's id before any network call (invariant 1).
 * Any failure returns null and the studio simply shows nothing extra.
 */
export async function describePhoto(input: z.input<typeof DescribeInput>): Promise<{ insight: PhotoInsightView | null }> {
  const { workspaceId } = await requireWorkspace();
  const parsed = DescribeInput.safeParse(input);
  if (!parsed.success) return { insight: null };
  const confirmed = await confirmUpload(workspaceId, parsed.data.publicId);
  if (!confirmed.ok) return { insight: null };
  const insight = await ensureInsight(confirmed.photo);
  return { insight: insight && { product: insight.product, ideas: insight.ideas } };
}

const CreateChatInput = z.object({
  publicId: z.string().min(1).max(255),
  // Words that tidy to nothing ("...") can't brief an ad (plan 08, lib/actions/ad-direction.ts).
  prompt: z.string().trim().min(1).max(PROMPT_MAX).refine((words) => cleanBrief(words).length > 0),
  variations: z.union([z.literal(2), z.literal(4)]),
  idempotencyKey: z.uuid(),
});

/**
 * What a press that doesn't fit this month's limit says. Free users hear what Pro gives;
 * a team without the Team plan can't generate at all (plan 19), so it hears that instead.
 */
function overLimit(entitlements: Entitlements, isAdmin: boolean): string {
  if (entitlements.plan === "free_team") {
    return isAdmin
      ? "Generating in a team needs the Team plan. Upgrade on the Pricing page."
      : "Generating in a team needs the Team plan. Ask a team admin to upgrade.";
  }
  const base = "Not enough generations left this month.";
  if (entitlements.plan === "free") return `${base} Pro has ${PLANS.pro.generationsPerMonth}.`;
  return entitlements.plan === "team" ? `${base} Your team's ${PLANS.team.generationsPerMonth} are shared.` : base;
}

const PROBLEMS = {
  not_found: "We couldn't find that photo. Choose it again.",
  invalid: "That photo can't be used. Use a JPG, PNG or WebP up to 10 MB.",
  unavailable: "Cloudinary didn't answer. Try again.",
  photo_in_use: "That photo is already in a chat. Choose it again.",
  account_deleted: "This account is being deleted.",
} as const;

/**
 * Generate on a new chat: confirm the photo with Cloudinary [network], then save the
 * chat, photo, prompt and queued jobs in one transaction [database], then open the chat
 * and run the jobs in `after()` [network, once the response is sent] (plan 07).
 * No network call overlaps the transaction (invariant 5).
 * Returns an error to show, or redirects (a repeat press opens the same chat and
 * re-kicks any of its jobs still queued; claiming is a compare-and-set, so that's safe).
 *
 * Charged in the transaction (plan 12). There is deliberately no "enough left?" read
 * before it: a retry of a press that already paid must find its chat, not be refused,
 * and only the conditional charge can tell the two apart.
 */
export async function createChat(input: z.input<typeof CreateChatInput>): Promise<{ error: string }> {
  const caller = await requireWorkspace();
  const parsed = CreateChatInput.safeParse(input);
  if (!parsed.success) return { error: "Check the photo and the prompt, then try again." };
  const { publicId, prompt, variations, idempotencyKey } = parsed.data;
  // The plan, from Clerk's claims, on every call: the browser's 4 is only a request.
  const entitlements = await getEntitlements();
  if (variations > entitlements.maxVariations) {
    return { error: `Your plan makes up to ${entitlements.maxVariations} ads at a time.` };
  }

  // Ask Cloudinary, not the browser: is this the caller's private photo, and what is it?
  const confirmed = await confirmUpload(caller.workspaceId, publicId);
  if (!confirmed.ok) return { error: PROBLEMS[confirmed.reason] };
  // Plan 14: what the photo shows, cached by describePhoto; if it isn't there yet, one
  // best-effort call now [network, before the transaction]. Never a reason to fail.
  const photo = { ...confirmed.photo, insight: await ensureInsight(confirmed.photo) };

  const saved = await createChatWithPhoto(caller, {
    photo,
    prompt,
    variations,
    idempotencyKey,
    limit: entitlements.generationsPerMonth,
  });
  if (!saved.ok) return { error: saved.reason === "over_limit" ? overLimit(entitlements, caller.isAdmin) : PROBLEMS[saved.reason] };

  // After the response (even though it ends in a redirect): the transaction has committed.
  const { jobIds } = saved;
  if (jobIds.length > 0) after(() => runJobs(caller.workspaceId, jobIds));

  // Refresh the layout's data (sidebar, usage pill) before leaving (AGENTS.md gotcha).
  refresh();
  redirect(`/c/${saved.chatId}`);
}

const EditAdInput = z
  .object({
    chatId: z.uuid(),
    adId: z.uuid(),
    action: z.enum(EDIT_ACTIONS),
    text: z.string().trim().max(PROMPT_MAX),
    idempotencyKey: z.uuid(),
  })
  // Edit and Remove need words that survive cleaning; Background may be empty.
  .refine(({ action, text }) => hasUsableWords(action, text));

const EDIT_PROBLEMS = {
  invalid: "Describe the change first.",
  not_found: "That ad isn't available. Pick another one.",
  sample: "Sample ads can't be edited.",
  account_deleted: "This account is being deleted.",
} as const;

/**
 * Edit, Background or Remove on one finished version (plan 09): save the request and its
 * queued job in one transaction [database], then run the job in `after()` [network, once
 * the response is sent]. The result becomes a new version whose parent is this one.
 * A repeat press (same key) writes nothing and re-kicks the job if it is still queued.
 */
export async function editAd(input: z.input<typeof EditAdInput>): Promise<{ ok: true } | { error: string }> {
  const caller = await requireWorkspace();
  const parsed = EditAdInput.safeParse(input);
  if (!parsed.success) return { error: EDIT_PROBLEMS.invalid };

  const entitlements = await getEntitlements();
  const saved = await queueEdit(caller, { ...parsed.data, limit: entitlements.generationsPerMonth });
  if (!saved.ok) return { error: saved.reason === "over_limit" ? overLimit(entitlements, caller.isAdmin) : EDIT_PROBLEMS[saved.reason] };

  const { jobIds } = saved;
  if (jobIds.length > 0) after(() => runJobs(caller.workspaceId, jobIds));
  // The chat page re-renders with the new message; the sidebar re-sorts (updatedAt).
  refresh();
  return { ok: true };
}

const GenerateMoreInput = z.object({
  chatId: z.uuid(),
  prompt: z.string().trim().min(1).max(PROMPT_MAX).refine((words) => cleanBrief(words).length > 0),
  idempotencyKey: z.uuid(),
});

const ROUND_PROBLEMS = {
  not_found: "We couldn't find this chat's photo. Start a new chat.",
  sample: "Sample chats can't make new ads.",
  account_deleted: "This account is being deleted.",
  nothing_failed: "Nothing here failed.",
} as const;

/**
 * Generate again in a saved chat (plan 15): read the chat's photo [database], confirm it and
 * read its cached insight with Cloudinary [network, before the transaction, invariant 5],
 * save the round and its charge [transaction], then run the jobs in `after()` [network].
 * The round's size comes from the database (the chat's first round, within the plan).
 * If Cloudinary can't answer, the round still goes ahead without the insight (plan 14's
 * rule: degrade, never block); the jobs themselves will fail and refund if the photo is gone.
 */
export async function generateMore(input: z.input<typeof GenerateMoreInput>): Promise<{ ok: true } | { error: string }> {
  const caller = await requireWorkspace();
  const parsed = GenerateMoreInput.safeParse(input);
  if (!parsed.success) return { error: "Describe the ad first." };
  const { chatId, prompt, idempotencyKey } = parsed.data;
  const entitlements = await getEntitlements();

  const photo = await chatPhoto(caller.workspaceId, chatId);
  if (!photo) return { error: ROUND_PROBLEMS.not_found };
  if (photo.sample) return { error: ROUND_PROBLEMS.sample };
  const confirmed = await confirmUpload(caller.workspaceId, photo.publicId);
  const insight = confirmed.ok ? await ensureInsight(confirmed.photo) : null;

  const saved = await queueRound(caller, {
    chatId,
    prompt,
    idempotencyKey,
    limit: entitlements.generationsPerMonth,
    maxVariations: entitlements.maxVariations,
    insight,
  });
  if (!saved.ok) return { error: saved.reason === "over_limit" ? overLimit(entitlements, caller.isAdmin) : ROUND_PROBLEMS[saved.reason] };

  const { jobIds } = saved;
  if (jobIds.length > 0) after(() => runJobs(caller.workspaceId, jobIds));
  // The chat re-renders with the new message; the sidebar re-sorts and the usage pill updates.
  refresh();
  return { ok: true };
}

const RetryInput = z.object({ chatId: z.uuid(), messageId: z.uuid(), idempotencyKey: z.uuid() });

/**
 * Retry a reply's failed ads (plan 15): new jobs under a new message, charged again
 * [transaction], run in `after()` [network]. The failed ones stay failed (invariant 4).
 */
export async function retryFailed(input: z.input<typeof RetryInput>): Promise<{ ok: true } | { error: string }> {
  const caller = await requireWorkspace();
  const parsed = RetryInput.safeParse(input);
  if (!parsed.success) return { error: "That reply isn't available." };

  const entitlements = await getEntitlements();
  const saved = await queueRetry(caller, { ...parsed.data, limit: entitlements.generationsPerMonth });
  if (!saved.ok) {
    if (saved.reason === "over_limit") return { error: overLimit(entitlements, caller.isAdmin) };
    return { error: saved.reason === "not_found" ? "That reply isn't available." : ROUND_PROBLEMS[saved.reason] };
  }

  const { jobIds } = saved;
  if (jobIds.length > 0) after(() => runJobs(caller.workspaceId, jobIds));
  refresh();
  return { ok: true };
}

const SelectAdInput = z.object({ chatId: z.uuid(), adId: z.uuid() });

/** Show this version in the chat's preview, and remember it (free, plan 09). */
export async function selectAd(input: z.input<typeof SelectAdInput>): Promise<{ ok: boolean }> {
  const { workspaceId } = await requireWorkspace();
  const parsed = SelectAdInput.safeParse(input);
  if (!parsed.success) return { ok: false };
  return { ok: await saveSelection(workspaceId, parsed.data.chatId, parsed.data.adId) };
}

const HeadlineInput = z.object({
  chatId: z.uuid(),
  adId: z.uuid(),
  // Cleaned to one line here; `checkHeadline` below decides what Cloudinary can draw.
  headline: z.string().max(PROMPT_MAX).transform(cleanHeadline),
});

const HEADLINE_PROBLEMS = {
  not_found: "That ad isn't available. Pick another one.",
  sample: "Sample ads can't take a headline.",
} as const;

/**
 * Set or clear one version's headline (plan 10). Free: one row's `headline` changes and
 * every format's signed URL draws the new words. Nothing is sent to Cloudinary here; the
 * next view renders it. An empty headline removes it.
 */
export async function setHeadline(input: z.input<typeof HeadlineInput>): Promise<{ ok: true } | { error: string }> {
  const { workspaceId } = await requireWorkspace();
  const parsed = HeadlineInput.safeParse(input);
  if (!parsed.success) return { error: "Check the headline, then try again." };
  const { chatId, adId, headline } = parsed.data;
  const problem = checkHeadline(headline);
  if (problem) return { error: problem };

  const saved = await saveHeadline(workspaceId, chatId, adId, headline || null);
  if (!saved.ok) return { error: HEADLINE_PROBLEMS[saved.reason] };
  // The page re-renders with URLs signed for the new words.
  refresh();
  return { ok: true };
}

const ExtendAdInput = z.object({ chatId: z.uuid(), adId: z.uuid(), idempotencyKey: z.uuid() });

const FILL_PROBLEMS = {
  not_found: "That ad isn't available. Pick another one.",
  sample: "Sample ads can't be extended.",
  account_deleted: "This account is being deleted.",
} as const;

/**
 * Extend to 16:9 (plan 10): queue this version's one generative fill [database], then run it
 * in `after()` [network, once the response is sent]. A repeat press, or a version that
 * already has a fill, writes nothing and gets that fill (re-kicked if it is still queued).
 */
export async function extendAd(input: z.input<typeof ExtendAdInput>): Promise<{ ok: true } | { error: string }> {
  const caller = await requireWorkspace();
  const parsed = ExtendAdInput.safeParse(input);
  if (!parsed.success) return { error: "Pick a finished ad first." };

  const entitlements = await getEntitlements();
  const saved = await queueFill(caller, { ...parsed.data, limit: entitlements.generationsPerMonth });
  if (!saved.ok) return { error: saved.reason === "over_limit" ? overLimit(entitlements, caller.isAdmin) : FILL_PROBLEMS[saved.reason] };

  if (saved.status === "queued") after(() => runJobs(caller.workspaceId, [saved.jobId]));
  // The page re-renders with the fill's status, and the studio polls until it lands.
  refresh();
  return { ok: true };
}
