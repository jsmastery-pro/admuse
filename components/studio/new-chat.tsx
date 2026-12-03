"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { ImageIcon, Plus, Sparkles, Zap } from "lucide-react";
import { Barcode } from "@/components/ui/barcode";
import { Button } from "@/components/ui/button";
import { ChoicePills } from "@/components/ui/choice-pills";
import { IconButton } from "@/components/ui/icon-button";
import { thinScrollbar } from "@/components/ui/styles";
import { Tag } from "@/components/ui/tag";
import type { Usage } from "@/lib/data/types";
import { createChat, describePhoto } from "@/app/(app)/(studio)/actions";
import { checkPrompt, checkUpload } from "@/lib/validation";
import { Composer } from "./composer";
import { StudioPanel } from "./studio-panel";
import { UploadDrop, type ChosenPhoto } from "./upload-drop";
import { uploadPhoto } from "./upload-photo";
import { CostLine } from "./cost-line";
import { PhotoInsight, type InsightState } from "./photo-insight";

/**
 * The empty studio: product photo, how many variations, the prompt, Generate.
 * Built only from design-system parts; the preview panel waits, empty.
 *
 * The photo uploads to Cloudinary as soon as it's picked (plan 06). Generate sends only
 * its public id; the server confirms it with Cloudinary, saves the chat and opens it.
 */
export function NewChat({ usage }: { usage: Usage }) {
  const [photo, setPhoto] = useState<ChosenPhoto | null>(null);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [variations, setVariations] = useState("2");
  const [prompt, setPrompt] = useState("");
  const [promptError, setPromptError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  // What AI Vision saw in the photo (plan 14). Only the current photo's answer is kept.
  const [insight, setInsight] = useState<InsightState>({ status: "idle" });
  const [saving, startSaving] = useTransition();
  const fileInput = useRef<HTMLInputElement>(null);
  // The photo being uploaded now. A result for any other file (replaced meanwhile) is ignored.
  const uploading = useRef<File | null>(null);
  // The photo on screen now, so a late describe answer for a replaced photo is ignored.
  const current = useRef<File | null>(null);
  // One key per press of Generate, kept for retries until the photo or prompt changes (invariant 3).
  const idempotencyKey = useRef<string | null>(null);

  // Free the local preview when it's replaced or the page closes (not when only its upload status changes).
  const previewUrl = photo?.previewUrl;
  useEffect(() => () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
  }, [previewUrl]);

  const left = Math.max(0, usage.limit - usage.used);
  const cost = Number(variations);
  const canAfford = left >= cost;

  function pick(file: File | null) {
    setNotice(null);
    setInsight({ status: "idle" });
    idempotencyKey.current = null;
    uploading.current = null;
    current.current = file;
    if (!file) {
      setPhoto(null);
      setPhotoError(null);
      return;
    }
    const problem = checkUpload(file);
    setPhotoError(problem);
    if (problem) return;

    setPhoto({ file, previewUrl: URL.createObjectURL(file), status: "uploading", publicId: null });
    uploading.current = file;
    uploadPhoto(file).then(
      (publicId) => {
        finishUpload(file, { status: "ready", publicId });
        readPhoto(file, publicId);
      },
      (error: unknown) => {
        console.error("[upload]", error);
        finishUpload(file, { status: "failed", publicId: null });
      },
    );
  }

  function finishUpload(file: File, result: Pick<ChosenPhoto, "status" | "publicId">) {
    if (uploading.current !== file) return; // replaced or removed meanwhile
    uploading.current = null;
    setPhoto((current) => (current?.file === file ? { ...current, ...result } : current));
  }

  /** Ask the server what the photo shows. Best effort: on any failure nothing is shown. */
  function readPhoto(file: File, publicId: string) {
    if (current.current !== file) return;
    setInsight({ status: "reading" });
    describePhoto({ publicId }).then(
      ({ insight: read }) => {
        if (current.current !== file) return; // replaced meanwhile
        setInsight(read ? { status: "read", insight: read } : { status: "idle" });
      },
      (error: unknown) => {
        console.error("[describe]", error);
        if (current.current === file) setInsight({ status: "idle" });
      },
    );
  }

  /** An idea fills an empty prompt, or is added to the end of what's typed. */
  function addIdea(idea: string) {
    const typed = prompt.trim().replace(/[,.\s]+$/, "");
    if (typed.toLowerCase().includes(idea.toLowerCase())) return;
    changePrompt(typed ? `${typed}, ${idea}` : idea);
    setPromptError(null);
  }

  function changePrompt(next: string) {
    setPrompt(next);
    idempotencyKey.current = null;
  }

  function changeVariations(next: string) {
    setVariations(next);
    idempotencyKey.current = null; // a different request, so a different key
  }

  function submit() {
    const photoProblem = photoError ?? checkUpload(photo?.file ?? null);
    const promptProblem = checkPrompt(prompt);
    setPhotoError(photoProblem);
    setPromptError(promptProblem);
    setNotice(null);
    if (photoProblem || promptProblem || !photo) return;
    if (photo.status === "uploading") return setNotice("Wait for the photo to finish uploading.");
    if (photo.status === "failed" || !photo.publicId) return setNotice("The photo didn't upload. Replace it to try again.");

    const publicId = photo.publicId;
    idempotencyKey.current ??= crypto.randomUUID();
    const key = idempotencyKey.current;
    startSaving(async () => {
      try {
        // On success the action redirects to the new chat; it only returns to report a problem.
        const result = await createChat({ publicId, prompt, variations: cost === 4 ? 4 : 2, idempotencyKey: key });
        setNotice(result.error);
      } catch (error) {
        console.error("[generate]", error);
        setNotice("Couldn't reach AdMuse. Try again.");
      }
    });
  }

  return (
    <div className="grid gap-4 md:grid-cols-2 xl:min-h-0 xl:grid-cols-[1fr_30rem] xl:grid-rows-[minmax(0,1fr)]">
      <StudioPanel label="New chat" innerClassName={`relative flex flex-col gap-5 xl:overflow-y-auto ${thinScrollbar}`}>
        <Tag tone="sand" icon={Zap} className="self-start">
          AI product ad generator
        </Tag>

        <div>
          <h1 className="font-display text-h2 font-bold uppercase tracking-display">Start a new ad</h1>
          <p className="mt-1 text-ink-muted">Upload a product photo, then describe the ad.</p>
        </div>

        <UploadDrop
          photo={photo}
          onPick={pick}
          error={photoError}
          inputRef={fileInput}
          className="min-h-64 xl:min-h-56 xl:shrink-0 xl:grow"
        />

        <PhotoInsight state={insight} onIdea={addIdea} disabled={saving} />

        <div className="flex flex-wrap items-center gap-3">
          <span className="font-display text-sm font-medium uppercase tracking-label">Variations</span>
          <ChoicePills
            name="variations"
            legend="Variations"
            value={variations}
            onValueChange={changeVariations}
            options={[
              { value: "2", label: "2" },
              { value: "4", label: "4", disabled: usage.maxVariations < 4 },
            ]}
          />
          {usage.maxVariations < 4 && (
            <Tag tone="mint" size="sm">
              {/* Plan 19: in a team, 4 comes with the team's plan. */}
              4 with {usage.for === "team" ? "Team" : "Pro"}
            </Tag>
          )}
        </div>

        <Composer
          prompt={prompt}
          onPromptChange={changePrompt}
          error={promptError}
          placeholder="A couple of words: mood, place, season…"
          leading={
            <IconButton icon={Plus} label="Add a product photo" bordered={false} onClick={() => fileInput.current?.click()} />
          }
          disabled={!canAfford || saving}
          onSubmit={submit}
          notice={saving ? "Checking your photo and saving the chat…" : notice}
        >
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <Button type="submit" variant="action" icon={Sparkles} disabled={!canAfford || saving}>
              Generate
            </Button>
            <CostLine usage={usage} cost={cost} />
          </div>
        </Composer>
      </StudioPanel>

      <StudioPanel label="Preview" className="hidden md:block" innerClassName="flex gap-3">
        <div className="flex flex-1 flex-col items-center justify-center gap-3 rounded-tile bg-sand p-6 text-center">
          <ImageIcon aria-hidden className="size-8 text-ink-muted" strokeWidth={1.5} />
          <p className="font-display text-sm text-ink-muted">Your ads show up here.</p>
        </div>
        <Barcode value="ADMUSE-PREVIEW-0426" orientation="vertical" size="h-52 w-2" className="shrink-0" />
      </StudioPanel>
    </div>
  );
}
