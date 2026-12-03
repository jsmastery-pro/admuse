import { Crop, Download, Pencil, RotateCcw, Sparkles, Type } from "lucide-react";
import { Barcode } from "@/components/ui/barcode";
import { Button, buttonStyles } from "@/components/ui/button";
import { ChoicePills } from "@/components/ui/choice-pills";
import { Glow } from "@/components/ui/glow";
import { ImageTile } from "@/components/ui/image-tile";
import { cx } from "@/lib/cx";
import { thinScrollbar } from "@/components/ui/styles";
import { AD_FORMATS, type Ad, type AdAction, type AdFormat } from "@/lib/data/types";
import { AdTile } from "./ad-tile";
import { StudioPanel } from "./studio-panel";

export const RESIZE_OPTIONS_ID = "resize-options";

type PreviewPanelProps = {
  /** The finished ad shown large, or null when none is ready. */
  ad: Ad | null;
  /** Ads from the same prompt, shown as thumbnails. */
  siblings: Ad[];
  /** The ad's family, oldest first: its original and every edit made from it (plan 09). */
  versions: Ad[];
  labelFor: (adId: string) => string;
  onSelect: (adId: string) => void;
  format: AdFormat;
  onFormatChange: (format: AdFormat) => void;
  resizeOpen: boolean;
  onToggleResize: () => void;
  onEdit: () => void;
  /** Write this version's headline in the composer (plan 10). */
  onHeadline: () => void;
  headlineActive: boolean;
  /** Start this version's 16:9 fill (plan 10). */
  onExtend: () => void;
  /** The Extend press is on its way to the server. */
  extending: boolean;
  /** Why the last Extend press was refused, if it was. */
  extendError: string | null;
  /** What to say when there's nothing to show yet, e.g. "Generating 2 ads · about a minute". */
  emptyText: string;
};

/**
 * The selected ad, large, at the chosen format, with its siblings and the
 * Edit / Resize / Download actions. On desktop the image fits the panel's
 * height (a size container); on phones it takes the full width.
 */
export function PreviewPanel({
  ad,
  siblings,
  versions,
  labelFor,
  onSelect,
  format,
  onFormatChange,
  resizeOpen,
  onToggleResize,
  onEdit,
  onHeadline,
  headlineActive,
  onExtend,
  extending,
  extendError,
  emptyText,
}: PreviewPanelProps) {
  const rendition = ad?.formats?.[format] ?? null;
  // A finished ad keeps the chosen format's shape even while its 16:9 doesn't exist yet.
  const ratio = rendition ? { w: rendition.width, h: rendition.height } : ad ? FRAMES[format] : FRAMES["4:5"];

  return (
    <StudioPanel label="Preview" id="preview" innerClassName="flex flex-col gap-5">
      <div className="flex min-h-0 xl:flex-1">
        <div
          className={cx(
            "flex min-w-0 flex-1 justify-center xl:@container-size",
            // Tall and square ads hang from the top, like the design; wide ones sit in the middle.
            ratio.w > ratio.h ? "items-center" : "items-start",
          )}
        >
          <div
            className="relative w-full xl:w-[min(100cqw,calc(100cqh*var(--ratio)))]"
            style={{ aspectRatio: `${ratio.w} / ${ratio.h}`, ["--ratio" as string]: ratio.w / ratio.h }}
          >
            {ad && rendition ? (
              <ImageTile
                src={rendition.url}
                alt={`${labelFor(ad.id)}${ad.headline ? `, headline "${ad.headline}"` : ""}: ${ad.alt}`}
                sizes="(min-width: 1280px) 480px, (min-width: 768px) 50vw, 100vw"
                priority
                className="size-full"
              />
            ) : ad && format === "16:9" ? (
              <FillState status={ad.fill} onExtend={onExtend} extending={extending} error={extendError} />
            ) : (
              <div className="flex size-full items-center justify-center rounded-tile bg-sand p-6 text-center">
                <p className="font-display text-sm text-ink-muted">{emptyText}</p>
              </div>
            )}
          </div>
        </div>
        {/* In the panel's right margin, as in the design, so the image keeps the full width. */}
        <Barcode
          value="ADMUSE-PREVIEW-0426"
          orientation="vertical"
          size="h-52 w-2"
          className="absolute -right-2.5 top-14 hidden md:block"
        />
      </div>

      {versions.length > 1 && (
        <Strip title="Versions">
          {versions.map((version, i) => (
            <li key={version.id} className="flex shrink-0 flex-col items-center gap-1">
              <AdTile
                ad={version}
                label={labelFor(version.id)}
                selected={version.id === ad?.id}
                onSelect={() => onSelect(version.id)}
                sizes="96px"
                className="size-18 xl:size-20"
              />
              <span className="font-display text-xs text-ink-muted">
                V{i + 1} · {MADE_BY[version.action]}
              </span>
            </li>
          ))}
        </Strip>
      )}

      {siblings.length > 1 && (
        <Strip title="Variations">
          {siblings.map((sibling) => (
            <li key={sibling.id} className="shrink-0">
              <AdTile
                ad={sibling}
                label={labelFor(sibling.id)}
                selected={sibling.id === ad?.id}
                onSelect={() => onSelect(sibling.id)}
                sizes="96px"
                className="size-18 xl:size-20"
              />
            </li>
          ))}
        </Strip>
      )}

      <div id={RESIZE_OPTIONS_ID} hidden={!resizeOpen} className="shrink-0">
        <ChoicePills
          name="format"
          legend="Ad format"
          className="justify-center"
          options={AD_FORMATS.map((value) => ({ value, label: value, disabled: !ad }))}
          value={format}
          onValueChange={(value) => onFormatChange(value as AdFormat)}
        />
      </div>

      <div className="flex shrink-0 flex-wrap justify-center gap-3">
        <Button size="sm" icon={Pencil} onClick={onEdit} disabled={!ad}>
          Edit
        </Button>
        <Button
          size="sm"
          icon={Type}
          onClick={onHeadline}
          disabled={!ad}
          aria-pressed={headlineActive}
          className="aria-pressed:bg-mint"
        >
          Headline
        </Button>
        <Button
          size="sm"
          icon={Crop}
          onClick={onToggleResize}
          disabled={!ad}
          aria-expanded={resizeOpen}
          aria-controls={RESIZE_OPTIONS_ID}
        >
          Resize
        </Button>
        {ad && rendition ? (
          <a
            href={rendition.downloadUrl}
            download
            target="_blank"
            rel="noopener"
            className={buttonStyles("action", undefined, "sm")}
          >
            <Download aria-hidden className="size-4" strokeWidth={2} />
            Download <span className="sr-only">{format}</span>
          </a>
        ) : (
          <Button size="sm" variant="action" icon={Download} disabled>
            Download
          </Button>
        )}
      </div>
    </StudioPanel>
  );
}

/** The frame's shape per format, before its image exists. */
const FRAMES: Record<AdFormat, { w: number; h: number }> = { "1:1": { w: 1, h: 1 }, "4:5": { w: 4, h: 5 }, "16:9": { w: 16, h: 9 } };

/**
 * 16:9 before it exists (plan 10): it is a generative fill, made once per version and only
 * when asked, so picking 16:9 never spends anything. Status is text, actions are pills.
 */
function FillState({
  status,
  onExtend,
  extending,
  error,
}: {
  status: Ad["fill"];
  onExtend: () => void;
  extending: boolean;
  error: string | null;
}) {
  const working = status === "queued" || status === "running";
  const text = working
    ? status === "running"
      ? "Extending to 16:9 · about 20 s"
      : "Waiting to start"
    : status === "failed"
      ? "The 16:9 fill failed · you weren't charged."
      : "16:9 extends the picture with AI · uses 1 generation.";
  return (
    <div
      className={cx(
        "relative isolate flex size-full flex-col items-center justify-center gap-3 overflow-hidden rounded-tile p-6 text-center",
        working ? "bg-mint-soft" : "bg-sand",
      )}
    >
      {working && (
        <>
          <Glow tone="teal" className="-z-10 left-1/4 -top-6 rotate-35 motion-safe:animate-pulse" />
          <Glow tone="mint" className="-z-10 right-1/4 -bottom-6 rotate-35 motion-safe:animate-pulse" />
        </>
      )}
      <p role="status" className="font-display text-sm text-ink-muted">
        {text}
      </p>
      {!working && (
        <Button size="sm" variant="action" icon={status === "failed" ? RotateCcw : Sparkles} onClick={onExtend} disabled={extending}>
          {extending ? "Sending…" : status === "failed" ? "Try again" : "Extend to 16:9"}
        </Button>
      )}
      {error && <p className="text-sm text-danger">{error}</p>}
    </div>
  );
}

/** What made each version, under its thumbnail. */
const MADE_BY: Record<AdAction, string> = {
  generate: "Original",
  edit: "Edit",
  background: "Background",
  remove: "Remove",
};

/** A titled row of thumbnails that scrolls sideways when it outgrows the panel. */
function Strip({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="shrink-0 space-y-2">
      <p className="text-center font-display text-xs font-semibold uppercase tracking-label text-ink-muted">{title}</p>
      {/* 6 px of padding: the selected tile's ring and offset (5 px) would be clipped by the scroller. */}
      <ul className={cx("relative -m-1.5 flex justify-center-safe gap-3 overflow-x-auto p-1.5", thinScrollbar)} aria-label={title}>
        {children}
      </ul>
    </div>
  );
}
