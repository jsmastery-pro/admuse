import { Crop, Download, Pencil } from "lucide-react";
import { Barcode } from "@/components/ui/barcode";
import { Button, buttonStyles } from "@/components/ui/button";
import { ChoicePills } from "@/components/ui/choice-pills";
import { ImageTile } from "@/components/ui/image-tile";
import { cx } from "@/lib/cx";
import { AD_FORMATS, type Ad, type AdFormat } from "@/lib/data/types";
import { AdTile } from "./ad-tile";
import { StudioPanel } from "./studio-panel";

export const RESIZE_OPTIONS_ID = "resize-options";

type PreviewPanelProps = {
  /** The finished ad shown large, or null when none is ready. */
  ad: Ad | null;
  /** Ads from the same prompt, shown as thumbnails. */
  siblings: Ad[];
  labelFor: (adId: string) => string;
  onSelect: (adId: string) => void;
  format: AdFormat;
  onFormatChange: (format: AdFormat) => void;
  resizeOpen: boolean;
  onToggleResize: () => void;
  onEdit: () => void;
  /** What to say when there's nothing to show yet, e.g. "Generating 2 ads · about 30 s". */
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
  labelFor,
  onSelect,
  format,
  onFormatChange,
  resizeOpen,
  onToggleResize,
  onEdit,
  emptyText,
}: PreviewPanelProps) {
  const rendition = ad?.formats?.[format] ?? null;
  const ratio = rendition ? { w: rendition.width, h: rendition.height } : { w: 4, h: 5 };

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
                alt={`${labelFor(ad.id)}: ${ad.alt}`}
                sizes="(min-width: 1280px) 480px, (min-width: 768px) 50vw, 100vw"
                priority
                className="size-full"
              />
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

      {siblings.length > 1 && (
        <ul className="flex shrink-0 justify-center gap-3" aria-label="Variations">
          {siblings.map((sibling) => (
            <li key={sibling.id}>
              <AdTile
                ad={sibling}
                label={labelFor(sibling.id)}
                selected={sibling.id === ad?.id}
                onSelect={() => onSelect(sibling.id)}
                sizes="112px"
                className="size-20 md:size-24 xl:size-28"
              />
            </li>
          ))}
        </ul>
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
