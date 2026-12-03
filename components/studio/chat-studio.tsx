"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { Crop, Eraser, Pencil, Plus, RotateCcw, Sparkles, Type, Wallpaper, Zap, type LucideIcon } from "lucide-react";
import { Button, buttonStyles } from "@/components/ui/button";
import { thinScrollbar } from "@/components/ui/styles";
import { ImageTile } from "@/components/ui/image-tile";
import { Tag } from "@/components/ui/tag";
import { editAd, extendAd, generateMore, retryFailed, selectAd, setHeadline } from "@/app/(app)/(studio)/actions";
import type { Ad, AdFormat, AssistantMessage, Chat, Message, Usage } from "@/lib/data/types";
import { nameAds } from "@/lib/data/labels";
import { checkHeadline, checkPrompt, cleanHeadline, PROMPT_MAX } from "@/lib/validation";
import { AdTile } from "./ad-tile";
import { Composer } from "./composer";
import { MessageBubble } from "./message-bubble";
import { PreviewPanel, RESIZE_OPTIONS_ID } from "./preview-panel";
import { statusLine } from "./status-line";
import { StudioPanel } from "./studio-panel";
import { useAdUpdates } from "./use-ad-updates";
import { CostLine } from "./cost-line";

type ChatStudioProps = { chat: Chat; usage: Usage };

/**
 * What the composer sends: a new ad, one of the edit pills on the selected version (plan 09),
 * or that version's headline (plan 10: free, drawn by Cloudinary, no new image).
 */
type Mode = "generate" | "edit" | "background" | "remove" | "headline";
type EditMode = Exclude<Mode, "generate" | "headline">;

const MODES: Record<EditMode, { pill: string; icon: LucideIcon; submit: string; placeholder: (name: string) => string }> = {
  edit: { pill: "Edit", icon: Pencil, submit: "Apply edit", placeholder: (name) => `Describe your edit to ${name}…` },
  background: {
    pill: "Background",
    icon: Wallpaper,
    submit: "Replace background",
    placeholder: () => "Describe the new background, or leave it empty…",
  },
  remove: { pill: "Remove", icon: Eraser, submit: "Remove it", placeholder: (name) => `What should we remove from ${name}?` },
};

/** The ad the preview opens on: the chat's saved selection, else its latest finished ad. */
function initialSelection(chat: Chat): string | null {
  const finished = chat.messages.flatMap((m) => (m.role === "assistant" ? m.ads : [])).filter((ad) => ad.status === "succeeded");
  return finished.find((ad) => ad.id === chat.selectedAdId)?.id ?? finished.at(-1)?.id ?? null;
}

/** Everything that happens inside one saved chat: the conversation and the preview. */
export function ChatStudio({ chat, usage }: ChatStudioProps) {
  const [selectedId, setSelectedId] = useState<string | null>(() => initialSelection(chat));

  // Replies whose ads are still on their way get live statuses from the status route (plan 07).
  const replies = useMemo(
    () => chat.messages.filter((message): message is AssistantMessage => message.role === "assistant"),
    [chat],
  );
  // After a press of Generate (or a Retry of failed ads) in this chat, the preview switches to
  // the new round's first finished ad: the user just asked for those (plan 15).
  const followRound = useRef(false);
  // A finished ad opens in the preview when nothing is picked yet, or when the preview still
  // shows the version it was made from (the server's auto-select does the same).
  const liveReplies = useAdUpdates(replies, (ad) => {
    if (followRound.current && ad.action === "generate" && ad.parentId === null) {
      followRound.current = false;
      setSelectedId(ad.id);
      // Remember it, as a click would (free; if it fails, the local pick stays).
      selectAd({ chatId: chat.id, adId: ad.id }).catch(() => {});
      return;
    }
    setSelectedId((current) => (current === null || current === ad.parentId ? ad.id : current));
  });
  const messages = useMemo<Message[]>(() => {
    const byId = new Map(liveReplies.map((reply) => [reply.id, reply]));
    return chat.messages.map((message) => (message.role === "assistant" ? (byId.get(message.id) ?? message) : message));
  }, [chat, liveReplies]);

  // Name every ad once ("Ad 1", "Ad 1 · V2"), with the same function the download route uses
  // to name files (lib/data/labels.ts). Versions are derived from parentId, never stored.
  const { allAds, labelFor, siblingsOf, familyOf } = useMemo(() => {
    const list: Ad[] = [];
    const groups = new Map<string, Ad[]>();
    for (const message of messages) {
      if (message.role !== "assistant") continue;
      for (const ad of message.ads) {
        list.push(ad);
        groups.set(ad.id, message.ads);
      }
    }
    const names = nameAds(list);
    return {
      allAds: list,
      familyOf: names.familyOf,
      labelFor: names.labelFor,
      siblingsOf: (id: string) => groups.get(id) ?? [],
    };
  }, [messages]);

  const finished = allAds.filter((ad) => ad.status === "succeeded");
  const [format, setFormat] = useState<AdFormat>("4:5");
  const [resizeOpen, setResizeOpen] = useState(false);
  const [mode, setMode] = useState<Mode>("generate");
  const [prompt, setPrompt] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [sending, startSending] = useTransition();
  // One key per press of the action button, kept until the server answers, so a retry after a
  // lost answer is the same press (invariant 3) and a new press gets a new key.
  const pressKey = useRef<string | null>(null);
  // Extend to 16:9 has its own press key and state: it runs from the preview, not the composer.
  const fillKey = useRef<string | null>(null);
  const [extending, startExtending] = useTransition();
  const [extendError, setExtendError] = useState<string | null>(null);
  // Retry failed has its own press key per reply, and its own state.
  const retryKeys = useRef(new Map<string, string>());
  const [retrying, startRetrying] = useTransition();

  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLOListElement>(null);

  // Open a chat at its latest message, and follow new ones (an edit adds a request and a reply).
  const messageCount = messages.length;
  useEffect(() => {
    const list = listRef.current;
    if (list) list.scrollTop = list.scrollHeight;
  }, [messageCount]);

  const selected = finished.find((ad) => ad.id === selectedId) ?? null;
  const lastAssistant = [...messages].reverse().find((m) => m.role === "assistant");
  // A chat saved before generating exists (plan 06) has prompts but no replies yet.
  const emptyText =
    lastAssistant?.role === "assistant"
      ? statusLine(lastAssistant.ads, lastAssistant.action)
      : messages.length > 0
        ? "Saved. Press Generate to make its ads."
        : "Nothing to preview yet.";

  const left = Math.max(0, usage.limit - usage.used);
  // A round makes as many ads as the chat's first one, within the plan (the server decides; this
  // number is only for the cost line).
  const firstRound = chat.messages.find((m) => m.role === "assistant" && m.action === "generate");
  const roundSize = Math.min(firstRound?.role === "assistant" ? firstRound.ads.length : 2, usage.maxVariations);
  const cost = mode === "generate" ? roundSize : 1;
  // Only the latest reply offers Retry: once retried, its new reply is the latest.
  const lastReplyId = lastAssistant?.role === "assistant" ? lastAssistant.id : null;
  const canAfford = left >= cost;

  function showPreview() {
    // Phones stack the preview under the conversation: bring it into view.
    if (window.matchMedia("(max-width: 767px)").matches) {
      const smooth = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      document.getElementById("preview")?.scrollIntoView({ behavior: smooth ? "smooth" : "auto" });
    }
  }

  function select(id: string, fromConversation = false) {
    setSelectedId(id);
    // Writing a headline follows the selection: show the newly picked version's words.
    if (mode === "headline") setPrompt(finished.find((ad) => ad.id === id)?.headline ?? "");
    if (fromConversation) showPreview();
    // Remember it, so a reload opens the same version. Free; if it fails, the local pick stays.
    selectAd({ chatId: chat.id, adId: id }).catch(() => {});
  }

  function toggleMode(next: EditMode | "headline") {
    if (!selected) return;
    const leaving = mode === next;
    setMode(leaving ? "generate" : next);
    // The headline field starts from the version's current words; other modes start empty.
    if (!leaving && next === "headline") setPrompt(selected.headline ?? "");
    else if (mode === "headline") setPrompt("");
    setError(null);
    setNotice(null);
    // A different kind of request is a different press.
    pressKey.current = null;
    inputRef.current?.focus();
  }

  /** Make a reply's failed ads again: new jobs, charged again; the failed ones stay (plan 15). */
  function retry(reply: AssistantMessage) {
    const key = retryKeys.current.get(reply.messageId) ?? crypto.randomUUID();
    retryKeys.current.set(reply.messageId, key);
    setError(null);
    setNotice(null);
    startRetrying(async () => {
      try {
        const result = await retryFailed({ chatId: chat.id, messageId: reply.messageId, idempotencyKey: key });
        retryKeys.current.delete(reply.messageId); // answered: saved or refused, the next press is new
        if ("error" in result) return setNotice(result.error);
        if (reply.action === "generate") followRound.current = true;
      } catch {
        // The answer was lost; the key stays, so pressing again can't queue it twice.
        setNotice("We couldn't reach AdMuse. Try again.");
      }
    });
  }

  function toggleResize(fromConversation = false) {
    setResizeOpen((open) => !open);
    if (fromConversation) showPreview();
  }

  /** Queue the selected version's one 16:9 fill (plan 10). A repeat press gets the same job. */
  function extend() {
    if (!selected) return;
    fillKey.current ??= crypto.randomUUID();
    const input = { chatId: chat.id, adId: selected.id, idempotencyKey: fillKey.current };
    setExtendError(null);
    startExtending(async () => {
      try {
        const result = await extendAd(input);
        fillKey.current = null; // answered: saved or refused, the next press is new
        if ("error" in result) setExtendError(result.error);
      } catch {
        // The answer was lost; the key stays, so pressing again can't queue a second fill.
        setExtendError("We couldn't reach AdMuse. Try again.");
      }
    });
  }

  function submitHeadline(ad: Ad) {
    const headline = cleanHeadline(prompt);
    const problem = checkHeadline(headline);
    setError(problem);
    setNotice(null);
    if (problem) return;
    startSending(async () => {
      try {
        // Setting a value is naturally idempotent: a repeat writes the same words.
        const result = await setHeadline({ chatId: chat.id, adId: ad.id, headline });
        if ("error" in result) return setError(result.error);
        setPrompt("");
        setMode("generate");
        setNotice(headline ? "Headline saved." : "Headline removed.");
      } catch {
        setError("We couldn't reach AdMuse. Try again.");
      }
    });
  }

  function submit() {
    if (mode === "headline") {
      if (!selected) return setError("Pick a finished ad first.");
      return submitHeadline(selected);
    }
    if (mode === "generate") {
      const problem = checkPrompt(prompt);
      setError(problem);
      setNotice(null);
      if (problem) return;
      pressKey.current ??= crypto.randomUUID();
      const round = { chatId: chat.id, prompt, idempotencyKey: pressKey.current };
      startSending(async () => {
        try {
          const result = await generateMore(round);
          pressKey.current = null; // answered: saved or refused, the next press is new
          if ("error" in result) return setError(result.error);
          followRound.current = true;
          setPrompt("");
        } catch {
          // The answer was lost; the key stays, so pressing again can't charge twice.
          setError("We couldn't reach AdMuse. Try again.");
        }
      });
      return;
    }
    if (!selected) return setError("Pick a finished ad first.");
    // Background may be empty (Cloudinary picks one); Edit and Remove need words.
    let problem: string | null;
    if (mode === "background") problem = prompt.trim().length > PROMPT_MAX ? `Keep it to ${PROMPT_MAX} characters or fewer.` : null;
    else if (!prompt.trim()) problem = mode === "remove" ? "Say what to remove." : "Describe the edit first.";
    else problem = checkPrompt(prompt);
    setError(problem);
    setNotice(null);
    if (problem) return;

    pressKey.current ??= crypto.randomUUID();
    const input = { chatId: chat.id, adId: selected.id, action: mode, text: prompt, idempotencyKey: pressKey.current };
    startSending(async () => {
      try {
        const result = await editAd(input);
        if ("error" in result) {
          setError(result.error);
          pressKey.current = null; // refused: nothing was saved, so the next press is new
          return;
        }
        pressKey.current = null;
        setPrompt("");
        setMode("generate");
      } catch {
        // The answer was lost; the key stays, so pressing again can't save it twice.
        setError("We couldn't reach AdMuse. Try again.");
      }
    });
  }

  const modeInfo = mode === "generate" || mode === "headline" ? null : MODES[mode];
  const selectedName = selected ? labelFor(selected.id) : "";
  const writingHeadline = mode === "headline";
  // Headlines are free, so they never wait for credits.
  const blocked = writingHeadline ? sending : !canAfford || sending;
  const headlineSubmit = !cleanHeadline(prompt) && selected?.headline ? "Remove headline" : "Save headline";

  return (
    <div className="grid gap-4 md:grid-cols-2 xl:min-h-0 xl:grid-cols-[1fr_30rem] xl:grid-rows-[minmax(0,1fr)]">
      <StudioPanel label="Conversation" innerClassName="flex flex-col gap-5">
        <Tag tone="sand" icon={Zap} className="self-start">
          AI product ad generator
        </Tag>

        {/* `relative`: a scroll box must contain its absolutely positioned children (each bubble's
            screen-reader label), or they escape it and make the whole page scroll. */}
        <ol ref={listRef} className={`relative -mx-1 space-y-6 px-1 xl:min-h-0 xl:flex-1 xl:overflow-y-auto ${thinScrollbar}`}>
          {messages.map((message) =>
            message.role === "user" ? (
              <MessageBubble key={message.id} role="user" createdAt={message.createdAt} author={message.author}>
                {message.editOfAdId && (
                  <Tag tone="soft" icon={Pencil} size="sm" className="mb-2">
                    Edit of {labelFor(message.editOfAdId)}
                  </Tag>
                )}
                <div className="flex items-start gap-3">
                  <p className="flex-1">{message.text}</p>
                  {message.photo && (
                    <ImageTile
                      src={message.photo.url}
                      alt={`Product photo: ${message.photo.alt}`}
                      sizes="56px"
                      className="size-14 shrink-0"
                    />
                  )}
                </div>
              </MessageBubble>
            ) : (
              <MessageBubble
                key={message.id}
                role="assistant"
                createdAt={message.createdAt}
                below={
                  <>
                    <ul className="grid max-w-md grid-cols-3 gap-3" aria-label="Ads">
                      {message.ads.map((ad) => (
                        <li key={ad.id}>
                          <AdTile
                            ad={ad}
                            label={labelFor(ad.id)}
                            selected={ad.id === selectedId}
                            onSelect={() => select(ad.id, true)}
                            sizes="(min-width: 768px) 150px, 30vw"
                            className="w-full"
                          />
                        </li>
                      ))}
                    </ul>
                    {message.id === lastReplyId && message.ads.some((ad) => ad.status === "failed") && (
                      <Button
                        size="sm"
                        icon={RotateCcw}
                        onClick={() => retry(message)}
                        disabled={retrying || sending || left < message.ads.filter((ad) => ad.status === "failed").length}
                      >
                        {retrying ? "Retrying…" : "Retry failed"}
                      </Button>
                    )}
                  </>
                }
              >
                <p>{statusLine(message.ads, message.action)}</p>
              </MessageBubble>
            ),
          )}
        </ol>

        <Composer
          prompt={prompt}
          onPromptChange={setPrompt}
          error={error}
          inputRef={inputRef}
          icon={writingHeadline ? Type : (modeInfo?.icon ?? Sparkles)}
          placeholder={
            writingHeadline && selected
              ? `Write a headline for ${selectedName}…`
              : modeInfo && selected
                ? modeInfo.placeholder(selectedName)
                : "Describe your next ad…"
          }
          disabled={blocked}
          onSubmit={submit}
          notice={notice}
        >
          <div className="flex flex-wrap gap-2">
            <Button
              type="submit"
              size="sm"
              variant="action"
              icon={writingHeadline ? Type : (modeInfo?.icon ?? Sparkles)}
              disabled={blocked}
            >
              {sending ? "Sending…" : writingHeadline ? headlineSubmit : (modeInfo?.submit ?? "Generate")}
            </Button>
            {(Object.keys(MODES) as EditMode[]).map((key) => (
              <Button
                key={key}
                size="sm"
                icon={MODES[key].icon}
                onClick={() => toggleMode(key)}
                disabled={!selected || sending}
                aria-pressed={mode === key}
                className="aria-pressed:bg-mint"
              >
                {MODES[key].pill}
              </Button>
            ))}
            <Button
              size="sm"
              icon={Type}
              onClick={() => toggleMode("headline")}
              disabled={!selected || sending}
              aria-pressed={writingHeadline}
              className="aria-pressed:bg-mint"
            >
              Headline
            </Button>
            <Button
              size="sm"
              icon={Crop}
              onClick={() => toggleResize(true)}
              disabled={!selected}
              aria-expanded={resizeOpen}
              aria-controls={RESIZE_OPTIONS_ID}
            >
              Resize
            </Button>
            <Link href="/" className={buttonStyles("secondary", undefined, "sm")}>
              <Plus aria-hidden className="size-4" strokeWidth={2} />
              New chat
            </Link>
          </div>
          {writingHeadline ? <p className="text-xs text-ink-muted">Headlines are free.</p> : <CostLine usage={usage} cost={cost} />}
        </Composer>
      </StudioPanel>

      <PreviewPanel
        ad={selected}
        siblings={selected ? siblingsOf(selected.id) : []}
        versions={selected ? familyOf(selected.id) : []}
        labelFor={labelFor}
        onSelect={(id) => select(id)}
        format={format}
        onFormatChange={setFormat}
        resizeOpen={resizeOpen}
        onToggleResize={() => toggleResize()}
        onEdit={() => toggleMode("edit")}
        onHeadline={() => toggleMode("headline")}
        headlineActive={writingHeadline}
        onExtend={extend}
        extending={extending}
        extendError={extendError}
        emptyText={emptyText}
      />
    </div>
  );
}
