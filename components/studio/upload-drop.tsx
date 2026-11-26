"use client";

import { useId, useState } from "react";
import { RefreshCw, Trash2, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CornerFrame } from "@/components/ui/corner-frame";
import { ImageTile } from "@/components/ui/image-tile";
import { cx } from "@/lib/cx";
import { UPLOAD_TYPES } from "@/lib/validation";

export type ChosenPhoto = { file: File; previewUrl: string };

type UploadDropProps = {
  photo: ChosenPhoto | null;
  /** Called with the picked or dropped file, or null for Remove. The parent validates. */
  onPick: (file: File | null) => void;
  error?: string | null;
  /** The hidden file input, so other controls (the composer's "+") can open the picker. */
  inputRef: React.RefObject<HTMLInputElement | null>;
  className?: string;
};

/**
 * Step one of a new chat: the product photo. Drop a file anywhere on the box or
 * press Choose photo. Nothing leaves the browser yet: it only shows a local
 * preview (the signed upload to Cloudinary comes with the uploads plan).
 */
export function UploadDrop({ photo, onPick, error, inputRef, className }: UploadDropProps) {
  const [dragging, setDragging] = useState(false);
  const errorId = useId();

  return (
    <CornerFrame size="sm" className={cx("p-2", className)}>
      <div
        onDragOver={(event) => {
          event.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(event) => {
          event.preventDefault();
          setDragging(false);
          const file = event.dataTransfer.files[0];
          if (file) onPick(file);
        }}
        className={cx(
          "flex h-full flex-col items-center justify-center gap-4 rounded-panel border border-dashed p-6 text-center transition",
          dragging ? "border-teal bg-mint-soft" : "border-line-soft",
          error && !dragging && "border-danger",
        )}
      >
        <input
          ref={inputRef}
          type="file"
          accept={UPLOAD_TYPES.join(",")}
          tabIndex={-1}
          aria-hidden
          className="hidden"
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) onPick(file);
            event.target.value = ""; // so picking the same file again still fires
          }}
        />

        {photo ? (
          <>
            <ImageTile
              src={photo.previewUrl}
              alt={`Your product photo: ${photo.file.name}`}
              sizes="192px"
              unoptimized
              className="size-36 md:size-44"
            />
            <p className="max-w-full truncate text-sm text-ink-muted">{photo.file.name}</p>
            <div className="flex gap-2">
              <Button size="sm" icon={RefreshCw} onClick={() => inputRef.current?.click()}>
                Replace
              </Button>
              <Button size="sm" icon={Trash2} onClick={() => onPick(null)}>
                Remove
              </Button>
            </div>
          </>
        ) : (
          <>
            <span className="inline-flex size-14 items-center justify-center rounded-tile bg-mint">
              <Upload aria-hidden className="size-7" strokeWidth={1.5} />
            </span>
            <div>
              <p className="font-display font-semibold">Drop a product photo</p>
              <p className="text-xs text-ink-muted">JPG, PNG or WebP · up to 10 MB</p>
            </div>
            <Button
              size="sm"
              onClick={() => inputRef.current?.click()}
              aria-describedby={error ? errorId : undefined}
            >
              Choose photo
            </Button>
          </>
        )}

        {error && (
          <p id={errorId} className="text-xs text-danger">
            {error}
          </p>
        )}
      </div>
    </CornerFrame>
  );
}
