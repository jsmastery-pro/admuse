/**
 * The studio's data contract: what the UI receives, not how it is stored.
 *
 * Components import only these types. Pages get values from the functions in
 * `lib/data/` (every one takes the workspace, plan 19), which run Prisma queries and map
 * rows onto these shapes. Storage can change without any component changing.
 */

/**
 * Who is asking, and in which workspace (plan 19). Built by `requireWorkspace()` from the
 * session, never from anything the browser sends.
 */
export type Caller = {
  /** The person (Clerk user id): who did it. */
  userId: string;
  /** Who owns it: the person's own id in Personal, the Clerk organization id in a team. */
  workspaceId: string;
  kind: "personal" | "team";
};

/** The life of one generation (invariant 4: it only moves forward). */
export type AdStatus = "queued" | "running" | "succeeded" | "failed";

/** The sizes a finished ad can be shown and downloaded in. */
export type AdFormat = "1:1" | "4:5" | "16:9";

export const AD_FORMATS: readonly AdFormat[] = ["1:1", "4:5", "16:9"];

/**
 * One way to show an ad. The URLs are opaque: the server builds (and signs) them, the
 * browser only uses them. Never assemble an image URL in a component.
 */
export type Rendition = {
  /** For display, cropped to `width`:`height`, with the ad's headline drawn on it. */
  url: string;
  /** Same image as a named JPG file: our download route, which redirects to a signed URL (plan 10). */
  downloadUrl: string;
  width: number;
  height: number;
};

/**
 * Every format of a finished ad. 1:1 and 4:5 are smart crops, always there; 16:9 is a
 * generative fill made once per version on request, so it is null until that fill succeeded.
 */
export type Formats = { "1:1": Rendition; "4:5": Rendition; "16:9": Rendition | null };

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
  /** Drawn on every format by Cloudinary (a text layer), never stored as pixels (plan 10). */
  headline: string | null;
  /** This version's 16:9 fill job: null when none was asked for (plan 10). */
  fill: AdStatus | null;
  /** Set only once the ad has succeeded. */
  formats: Formats | null;
};

export type ProductPhoto = {
  url: string;
  alt: string;
};

export type UserMessage = {
  id: string;
  role: "user";
  /** Who sent it (Clerk user id). The page turns it into a name in team chats (plan 19). */
  authorId: string;
  /** Team chats only: the sender as Clerk shows them, read per request. */
  author?: { name: string; imageUrl: string | null };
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
  /** Last activity (ISO). Free's history shows chats active in the last 30 days (plan 12). */
  updatedAt: string;
  /** The ad shown in the preview (presentation data, changes in place). */
  selectedAdId: string | null;
  /** Oldest first. */
  messages: Message[];
};

/** This month's generations: used counts every ad that hasn't failed (failures are refunded). */
export type Usage = {
  /** The plan Clerk Billing says this workspace is on (plans 12 and 19). */
  plan: "free" | "pro" | "free_team" | "team";
  /** "Free", "Pro", "Free team" or "Team". */
  planName: string;
  /** A person's own count, or a team's shared one. */
  for: "personal" | "team";
  used: number;
  limit: number;
  /** Most variations one prompt may ask for. */
  maxVariations: number;
};
