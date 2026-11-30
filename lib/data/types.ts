/**
 * The studio's data contract: what the UI receives, not how it is stored.
 *
 * Components import only these types. Pages get values from the functions in
 * `lib/data/` (every one takes `userId`), which run Prisma queries and map rows
 * onto these shapes. Storage can change without any component changing.
 */

/** The life of one generation (invariant 4: it only moves forward). */
export type AdStatus = "queued" | "running" | "succeeded" | "failed";

/** The sizes a finished ad can be shown and downloaded in. */
export type AdFormat = "1:1" | "4:5" | "16:9";

export const AD_FORMATS: readonly AdFormat[] = ["1:1", "4:5", "16:9"];

/**
 * One way to show an ad. The URLs are opaque: the server builds (and later
 * signs) them, the browser only uses them. Never assemble an image URL in a component.
 */
export type Rendition = {
  /** For display, cropped to `width`:`height` by its frame. */
  url: string;
  /** Same image at this size, served as a file download. */
  downloadUrl: string;
  width: number;
  height: number;
};

/** What made an ad: a prompt, or one of the edit pills (plan 09). */
export type AdAction = "generate" | "edit" | "background" | "remove";

/** One AI-made image (one generation). */
export type Ad = {
  id: string;
  status: AdStatus;
  action: AdAction;
  /**
   * The ad this one was made from (an edit's source version), or null when it was made
   * from the product photo. Versions form a tree through this id (data model §5).
   */
  parentId: string | null;
  /** Describes the image for screen readers. */
  alt: string;
  /** Set only once the ad has succeeded. */
  formats: Record<AdFormat, Rendition> | null;
};

export type ProductPhoto = {
  url: string;
  alt: string;
};

export type UserMessage = {
  id: string;
  role: "user";
  /** ISO 8601. */
  createdAt: string;
  text: string;
  /** The product photo sent with this prompt, if any. */
  photo: ProductPhoto | null;
  /** Set when this prompt asks to edit an earlier ad. */
  editOfAdId: string | null;
};

/** AdMuse has no language model: an assistant message is the ads a prompt produced. */
export type AssistantMessage = {
  id: string;
  role: "assistant";
  /** The user message whose jobs these are. The studio polls its status by this id. */
  messageId: string;
  /** What the user asked for: a new ad, or an edit of one. */
  action: AdAction;
  createdAt: string;
  ads: Ad[];
};

export type Message = UserMessage | AssistantMessage;

/** A row in the sidebar. */
export type ChatSummary = {
  id: string;
  title: string;
  updatedAt: string;
  thumbnail: ProductPhoto | null;
};

export type Chat = {
  id: string;
  title: string;
  /** The ad shown in the preview (presentation data, changes in place). */
  selectedAdId: string | null;
  /** Oldest first. */
  messages: Message[];
};

/** This month's generations: used counts every ad that hasn't failed (failures are refunded). */
export type Usage = {
  used: number;
  limit: number;
  /** Most variations one prompt may ask for. */
  maxVariations: number;
};
