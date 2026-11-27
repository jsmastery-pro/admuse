"use client";

import { useEffect, useRef, useState } from "react";
import { ImageIcon, Plus, Sparkles, Zap } from "lucide-react";
import { Barcode } from "@/components/ui/barcode";
import { Button } from "@/components/ui/button";
import { ChoicePills } from "@/components/ui/choice-pills";
import { IconButton } from "@/components/ui/icon-button";
import { thinScrollbar } from "@/components/ui/styles";
import { Tag } from "@/components/ui/tag";
import type { Usage } from "@/lib/data/types";
import { checkPrompt, checkUpload } from "@/lib/validation";
import { Composer, NOT_CONNECTED } from "./composer";
import { StudioPanel } from "./studio-panel";
import { UploadDrop, type ChosenPhoto } from "./upload-drop";

/**
 * The empty studio: product photo, how many variations, the prompt, Generate.
 * Built only from design-system parts; the preview panel waits, empty.
 */
export function NewChat({ usage }: { usage: Usage }) {
  const [photo, setPhoto] = useState<ChosenPhoto | null>(null);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [variations, setVariations] = useState("2");
  const [prompt, setPrompt] = useState("");
  const [promptError, setPromptError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  // Free the local preview when it's replaced or the page closes.
  useEffect(() => () => {
    if (photo) URL.revokeObjectURL(photo.previewUrl);
  }, [photo]);

  const left = Math.max(0, usage.limit - usage.used);
  const cost = Number(variations);
  const canAfford = left >= cost;

  function pick(file: File | null) {
    setNotice(null);
    if (!file) {
      setPhoto(null);
      setPhotoError(null);
      return;
    }
    const problem = checkUpload(file);
    setPhotoError(problem);
    if (!problem) setPhoto({ file, previewUrl: URL.createObjectURL(file) });
  }

  function submit() {
    const photoProblem = photoError ?? checkUpload(photo?.file ?? null);
    const promptProblem = checkPrompt(prompt);
    setPhotoError(photoProblem);
    setPromptError(promptProblem);
    setNotice(photoProblem || promptProblem ? null : NOT_CONNECTED);
  }

  return (
    <div className="grid gap-4 md:grid-cols-2 xl:min-h-0 xl:grid-cols-[1fr_30rem] xl:grid-rows-[minmax(0,1fr)]">
      <StudioPanel label="New chat" innerClassName={`flex flex-col gap-5 xl:overflow-y-auto ${thinScrollbar}`}>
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
          className="min-h-64 xl:min-h-56 xl:flex-1"
        />

        <div className="flex flex-wrap items-center gap-3">
          <span className="font-display text-sm font-medium uppercase tracking-label">Variations</span>
          <ChoicePills
            name="variations"
            legend="Variations"
            value={variations}
            onValueChange={setVariations}
            options={[
              { value: "2", label: "2" },
              { value: "4", label: "4", disabled: usage.maxVariations < 4 },
            ]}
          />
          {usage.maxVariations < 4 && (
            <Tag tone="mint" size="sm">
              4 with Pro
            </Tag>
          )}
        </div>

        <Composer
          prompt={prompt}
          onPromptChange={setPrompt}
          error={promptError}
          placeholder="Describe the ad: mood, light, setting…"
          leading={
            <IconButton icon={Plus} label="Add a product photo" bordered={false} onClick={() => fileInput.current?.click()} />
          }
          disabled={!canAfford}
          onSubmit={submit}
          notice={notice}
        >
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <Button type="submit" variant="action" icon={Sparkles} disabled={!canAfford}>
              Generate
            </Button>
            <p className="text-xs text-ink-muted">
              {canAfford ? `Uses ${cost} of your ${left} left this month.` : "Not enough generations left this month."}
            </p>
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
