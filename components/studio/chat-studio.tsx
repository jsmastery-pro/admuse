"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { Crop, Pencil, Plus, RotateCcw, Sparkles, Zap } from "lucide-react";
import { Button, buttonStyles } from "@/components/ui/button";
import { thinScrollbar } from "@/components/ui/styles";
import { ImageTile } from "@/components/ui/image-tile";
import { Tag } from "@/components/ui/tag";
import type { Ad, AdFormat, AssistantMessage, Chat, Message, Usage } from "@/lib/data/types";
import { checkPrompt } from "@/lib/validation";
import { AdTile } from "./ad-tile";
import { Composer, NOT_CONNECTED } from "./composer";
import { MessageBubble } from "./message-bubble";
import { PreviewPanel, RESIZE_OPTIONS_ID } from "./preview-panel";
import { statusLine } from "./status-line";
import { StudioPanel } from "./studio-panel";
import { useAdUpdates } from "./use-ad-updates";

type ChatStudioProps = { chat: Chat; usage: Usage };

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
  // With nothing picked yet, the first ad to finish fills the preview (the server does the same).
  const liveReplies = useAdUpdates(replies, (adId) => setSelectedId((current) => current ?? adId));
  const messages = useMemo<Message[]>(() => {
    const byId = new Map(liveReplies.map((reply) => [reply.id, reply]));
    return chat.messages.map((message) => (message.role === "assistant" ? (byId.get(message.id) ?? message) : message));
  }, [chat, liveReplies]);

  // Number every ad in the chat once: "Ad 1", "Ad 2", …, and remember who its siblings are.
  const { allAds, labelFor, siblingsOf } = useMemo(() => {
    const list: Ad[] = [];
    const groups = new Map<string, Ad[]>();
    for (const message of messages) {
      if (message.role !== "assistant") continue;
      for (const ad of message.ads) {
        list.push(ad);
        groups.set(ad.id, message.ads);
      }
    }
    const numbers = new Map(list.map((ad, i) => [ad.id, i + 1]));
    return {
      allAds: list,
      labelFor: (id: string) => `Ad ${numbers.get(id) ?? "?"}`,
      siblingsOf: (id: string) => groups.get(id) ?? [],
    };
  }, [messages]);

  const finished = allAds.filter((ad) => ad.status === "succeeded");
  const [format, setFormat] = useState<AdFormat>("4:5");
  const [resizeOpen, setResizeOpen] = useState(false);
  const [mode, setMode] = useState<"generate" | "edit">("generate");
  const [prompt, setPrompt] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLOListElement>(null);

  // Open a chat at its latest message.
  useEffect(() => {
    const list = listRef.current;
    if (list) list.scrollTop = list.scrollHeight;
  }, []);

  const selected = finished.find((ad) => ad.id === selectedId) ?? null;
  const lastAssistant = [...messages].reverse().find((m) => m.role === "assistant");
  // A chat saved before generating exists (plan 06) has prompts but no replies yet.
  const emptyText =
    lastAssistant?.role === "assistant"
      ? statusLine(lastAssistant.ads)
      : messages.length > 0
        ? `Saved. ${NOT_CONNECTED}`
        : "Nothing to preview yet.";

  const left = Math.max(0, usage.limit - usage.used);
  const cost = mode === "edit" ? 1 : usage.maxVariations;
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
  }

  function startEdit() {
    if (!selected) return;
    setMode((current) => (current === "edit" ? "generate" : "edit"));
    setNotice(null);
    inputRef.current?.focus();
  }

  function toggleResize(fromConversation = false) {
    setResizeOpen((open) => !open);
    if (fromConversation) showPreview();
  }

  function submit() {
    const problem = checkPrompt(prompt);
    setError(problem);
    setNotice(problem ? null : NOT_CONNECTED);
  }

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
                <p>{statusLine(message.ads)}</p>
              </MessageBubble>
            ),
          )}
        </ol>

        <Composer
          prompt={prompt}
          onPromptChange={setPrompt}
          error={error}
          inputRef={inputRef}
          icon={mode === "edit" ? Pencil : Sparkles}
          placeholder={
            mode === "edit" && selected ? `Describe your edit to ${labelFor(selected.id)}…` : "Describe your next ad…"
          }
          disabled={!canAfford}
          onSubmit={submit}
          notice={notice}
        >
          <div className="flex flex-wrap gap-2">
            <Button type="submit" size="sm" variant="action" icon={Sparkles} disabled={!canAfford}>
              {mode === "edit" ? "Apply edit" : "Generate"}
            </Button>
            <Button size="sm" icon={Pencil} onClick={startEdit} disabled={!selected} aria-pressed={mode === "edit"} className="aria-pressed:bg-mint">
              Edit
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
        labelFor={labelFor}
        onSelect={(id) => select(id)}
        format={format}
        onFormatChange={setFormat}
        resizeOpen={resizeOpen}
        onToggleResize={() => toggleResize()}
        onEdit={startEdit}
        emptyText={emptyText}
      />
    </div>
  );
}
