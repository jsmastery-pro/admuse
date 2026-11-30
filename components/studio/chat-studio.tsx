"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { Crop, Eraser, Pencil, Plus, RotateCcw, Sparkles, Wallpaper, Zap, type LucideIcon } from "lucide-react";
import { Button, buttonStyles } from "@/components/ui/button";
import { thinScrollbar } from "@/components/ui/styles";
import { ImageTile } from "@/components/ui/image-tile";
import { Tag } from "@/components/ui/tag";
import { editAd, selectAd } from "@/app/(app)/(studio)/actions";
import type { Ad, AdFormat, AssistantMessage, Chat, Message, Usage } from "@/lib/data/types";
import { checkPrompt, PROMPT_MAX } from "@/lib/validation";
import { AdTile } from "./ad-tile";
import { Composer, NOT_CONNECTED } from "./composer";
import { MessageBubble } from "./message-bubble";
import { PreviewPanel, RESIZE_OPTIONS_ID } from "./preview-panel";
import { statusLine } from "./status-line";
import { StudioPanel } from "./studio-panel";
import { useAdUpdates } from "./use-ad-updates";

type ChatStudioProps = { chat: Chat; usage: Usage };

/** What the composer sends: a new ad, or one of the edit pills on the selected version (plan 09). */
type Mode = "generate" | "edit" | "background" | "remove";
type EditMode = Exclude<Mode, "generate">;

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
  // A finished ad opens in the preview when nothing is picked yet, or when the preview still
  // shows the version it was made from (the server's auto-select does the same).
  const liveReplies = useAdUpdates(replies, (ad) =>
    setSelectedId((current) => (current === null || current === ad.parentId ? ad.id : current)),
  );
  const messages = useMemo<Message[]>(() => {
    const byId = new Map(liveReplies.map((reply) => [reply.id, reply]));
    return chat.messages.map((message) => (message.role === "assistant" ? (byId.get(message.id) ?? message) : message));
  }, [chat, liveReplies]);

  // Name every ad once. Originals are "Ad 1", "Ad 2", …; an ad with edits is a family, and each
  // member is "Ad 1 · V2", numbered oldest first. Versions are derived from parentId, never stored.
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
    const byId = new Map(list.map((ad) => [ad.id, ad]));
    const rootOf = (ad: Ad): Ad => {
      let current = ad;
      for (let hops = 0; current.parentId && byId.has(current.parentId) && hops < list.length; hops++) {
        current = byId.get(current.parentId)!;
      }
      return current;
    };
    // A failed edit made no image, so it isn't a version: it stays out of the family.
    const isFailedEdit = (ad: Ad) => ad.status === "failed" && ad.parentId !== null;
    const families = new Map<string, Ad[]>();
    for (const ad of list) {
      if (isFailedEdit(ad)) continue;
      const root = rootOf(ad).id;
      families.set(root, [...(families.get(root) ?? []), ad]);
    }
    const roots = list.filter((ad) => rootOf(ad).id === ad.id);
    const numbers = new Map(roots.map((ad, i) => [ad.id, i + 1]));
    const familyOf = (id: string) => {
      const ad = byId.get(id);
      return ad ? (families.get(rootOf(ad).id) ?? [ad]) : [];
    };
    return {
      allAds: list,
      familyOf,
      labelFor: (id: string) => {
        const ad = byId.get(id);
        if (!ad) return "Ad ?";
        const name = `Ad ${numbers.get(rootOf(ad).id) ?? "?"}`;
        if (isFailedEdit(ad)) return `${name} · failed edit`;
        const family = familyOf(id);
        return family.length > 1 ? `${name} · V${family.indexOf(ad) + 1}` : name;
      },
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
        ? `Saved. ${NOT_CONNECTED}`
        : "Nothing to preview yet.";

  const left = Math.max(0, usage.limit - usage.used);
  const cost = mode === "generate" ? usage.maxVariations : 1;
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
    if (fromConversation) showPreview();
    // Remember it, so a reload opens the same version. Free; if it fails, the local pick stays.
    selectAd({ chatId: chat.id, adId: id }).catch(() => {});
  }

  function toggleMode(next: EditMode) {
    if (!selected) return;
    setMode((current) => (current === next ? "generate" : next));
    setError(null);
    setNotice(null);
    inputRef.current?.focus();
  }

  function toggleResize(fromConversation = false) {
    setResizeOpen((open) => !open);
    if (fromConversation) showPreview();
  }

  function submit() {
    if (mode === "generate") {
      const problem = checkPrompt(prompt);
      setError(problem);
      setNotice(problem ? null : NOT_CONNECTED);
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

  const modeInfo = mode === "generate" ? null : MODES[mode];
  const selectedName = selected ? labelFor(selected.id) : "";

  return (
    <div className="grid gap-4 md:grid-cols-2 xl:min-h-0 xl:grid-cols-[1fr_30rem] xl:grid-rows-[minmax(0,1fr)]">
      <StudioPanel label="Conversation" innerClassName="flex flex-col gap-5">
        <Tag tone="sand" icon={Zap} className="self-start">
          AI product ad generator
        </Tag>

        <ol ref={listRef} className={`-mx-1 space-y-6 px-1 xl:min-h-0 xl:flex-1 xl:overflow-y-auto ${thinScrollbar}`}>
          {messages.map((message) =>
            message.role === "user" ? (
              <MessageBubble key={message.id} role="user" createdAt={message.createdAt}>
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
                    {message.ads.some((ad) => ad.status === "failed") && (
                      <Button size="sm" icon={RotateCcw} onClick={() => setNotice(NOT_CONNECTED)}>
                        Retry failed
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
          icon={modeInfo?.icon ?? Sparkles}
          placeholder={modeInfo && selected ? modeInfo.placeholder(selectedName) : "Describe your next ad…"}
          disabled={!canAfford || sending}
          onSubmit={submit}
          notice={notice}
        >
          <div className="flex flex-wrap gap-2">
            <Button type="submit" size="sm" variant="action" icon={modeInfo?.icon ?? Sparkles} disabled={!canAfford || sending}>
              {sending ? "Sending…" : (modeInfo?.submit ?? "Generate")}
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
          <p className="text-xs text-ink-muted">
            {canAfford
              ? `Uses ${cost} of your ${left} left this month.`
              : "Not enough generations left this month."}
          </p>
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
        emptyText={emptyText}
      />
    </div>
  );
}
