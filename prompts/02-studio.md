# 02 · Studio (UI on sample data)

Status: done

<!-- review → approved → done, or dropped. Only the user approves. -->

**Request:** "Build the studio from the attached design using only our design system components. Include the chat sidebar with New chat, a conversation with variations, the preview, resize and download, and how an ad looks while waiting, generating, done or failed. Build the empty state with product upload and prompt box from the same components and show me what you chose. Use sample data through a small data layer for now so we can swap in the real database later without touching the components, and make it work on phones."

## Goal

A developer opens `/` and sees a new-chat studio: a sidebar of recent chats, a centre panel where they upload a product photo and describe the ad, and an empty preview. They open `/c/<chatId>` and see a saved chat: their prompts, the ads each prompt produced (waiting, generating, done or failed), and a large preview of the selected ad. There they can pick a variation, switch it between 1:1, 4:5 and 16:9, and download it. Every value on screen comes from `lib/data/`, which serves sample data today. A later plan replaces those function bodies with Prisma queries, and no component changes. The layout works at 1440 px and at 390 px.

## Out of scope

- **Real generation, edits, retries and uploads.** Generate, Send and Retry validate their input, then show one line: "Sample data: generating isn't connected yet." There are no jobs, no Cloudinary calls and no server actions. *(user's choice)*
- **Auth.** There is no Clerk yet. `requireUserId()` is a placeholder that returns the sample user (see Decisions).
- **Database, schema and `docs/data-model.md`.** The types in `lib/data/types.ts` are the UI's contract, not tables. The data-model session maps tables onto them later.
- **Polling.** Ads in the sample data never change status. The narrow per-message status route arrives with jobs. The components already render whatever status they're given.
- **Chat rename and delete.** The design's "…" menu is left out until those exist. *(user's choice)*
- **Notifications.** The design's bell and its yellow dot have no data source in v1, so they're left out.
- **Headlines, HD download, and 16:9 generative fill as a paid job.** In this plan 16:9 is a plain crop, like 1:1 and 4:5. The later plan adds the fill job and its cost of 1.
- **LLM chat.** The design's assistant asks "Prefer any specific style or mood?". AdMuse has no language model. Assistant messages are status text built from the ads' statuses, so the sample conversations show no invented AI replies.
- Pricing and Profile pages. The header links to them still 404.

## Decisions

- **Photos: Unsplash placeholders** *(user's choice)*. Every product shot and ad image lives in `lib/data/sample/photos.ts`, marked `PLACEHOLDER`. The host is already allowed. I pick the closest matches while building and list their IDs in Result.
- **Generate, Send and Retry validate, then say so** *(user's choice)*. The prompt must be 1–500 characters. The photo must be JPG, PNG or WebP and at most 10 MB. An invalid field shows its error under it. Valid input shows the notice above in a `role="status"` line. No fake jobs.
- **AppHeader's active link becomes a mint pill with a trailing arrow** *(user's choice)*. Inactive links keep their icon and label. The change is in `components/ui/app-header.tsx`, so `/design-system` updates too.
- **No "…" chat menu** *(user's choice)*.
- **Header usage pill instead of "240 CREDITS".** It's a mint `Tag` with a zap icon: "3 GENERATIONS LEFT" on desktop, "3 LEFT" on phones. Because: the design's number is invented, and AdMuse's unit is a *generation* with a monthly limit. The number comes from `getUsage(userId)`.
- **Usage is derived from the sample ledger, not hard-coded.** `getUsage` counts the sample user's ads created this UTC calendar month that are not `failed`. Because: the real `Generation` table is the ledger, and failed jobs are refunded. Deriving it now keeps the pill consistent with the chats on screen. The sample user is on Free: limit 10, 2 variations.
- **Assistant text is derived in the UI from ad statuses** by one pure function (`statusLine(ads)`):
  - all waiting: "Waiting to start · 2 ads"
  - any generating: "Generating 2 ads · about 30 s"
  - all done: "Here are 2 ads."
  - some failed: "1 ad failed · the generation was refunded."

  Because: status is text (AGENTS.md), and the database will store statuses, not sentences.
- **Avatar** is the plan 01 placeholder photo, linked to `/profile`. Later it becomes Clerk's `<UserButton />` in the same `actions` slot. It isn't a button that does nothing.
- **`requireUserId()` placeholder in `lib/auth.ts`.** It awaits `connection()`, then returns `"user_sample"`. It's commented `PLACEHOLDER until the auth plan`. Because: every page already gets the right first line, and the placeholder is per-request runtime data just like Clerk's `auth()`. So the Suspense structure we build now is the one the real check needs. Trade-off: until auth lands, everyone is the sample user. That's acceptable while there's no real data and no deployment.
- **Selection and format are client state for now.** The initial value comes from `chat.selectedAdId` (falling back to the newest finished ad) and 4:5. Persisting `selectedAdId` is a later server action (invariant 6: presentation data, changed in place).
- **Formats are renditions the data layer hands out.** Each finished ad carries `formats["1:1" | "4:5" | "16:9"] = { url, downloadUrl, width, height }`. The UI never builds an image URL. Because: later these become signed Cloudinary URLs (invariant 7, derive cheap). Only the server can sign them, so the component contract must already treat them as opaque.
  - *Sample:* `url` is the bare Unsplash photo. The current `remotePatterns` entry blocks query strings, and the frame crops it with `object-cover` at the rendition's aspect ratio. `downloadUrl` adds `?w=…&h=…&fit=crop&dl=<name>.jpg`; Unsplash is imgix, so `dl` sends `Content-Disposition: attachment`. I'll confirm that with `curl -I` while building. If it doesn't hold, Download opens the cropped image in a new tab, and I'll note it.
- **Timestamps** come from the data layer as ISO strings. A tiny client `<When>` formats them in the viewer's time zone: today shows "10:24", earlier shows "Oct 26". It uses `useSyncExternalStore`, so the server renders a UTC fallback with no hydration mismatch.
- **Sample times are relative to the request**, so the screen always looks like the design (perfume "today", older chats "last month"):
  - Headphone Ad: 1 min ago
  - Sneaker Launch: 2 min ago
  - Perfume Campaign: 12 min ago
  - Skincare Product: 32 days ago
  - Coffee Brand: 35 days ago

  They're computed after `connection()` (the Cache Components clock gotcha). Within about 12 minutes of midnight on the 1st, the month count can be off by a chat. That's accepted for sample data.
- **A small simulated delay (250 ms) in the sample layer**, so loading states show as they will with a real database. Removed at the swap.
- **Chat ID `chat_unreachable` throws** inside the sample layer, to exercise the error boundary. It's documented in `lib/data/sample/store.ts` and removed at the swap.
- **No zod in this plan.** No server boundary accepts input: the only server input is the `chatId` path param, which is a lookup key (unknown → 404). Client-side checks are plain functions in `lib/validation.ts` (prompt length, file type and size), so the later server actions reuse the same limits. zod arrives, as a dependency to approve, with the first server action.
- **New `Input` size `lg`** (48 px tall) for the composer, which the design draws taller than form fields. **`ChoicePills` gains optional controlled `value` + `onValueChange`.** **`ImageTile` gains `unoptimized`**, for the local `blob:` preview of an upload. Small extensions to design-system components, not new primitives.
- **Composer leading slot:**
  - New chat: a "+" `IconButton` that opens the file picker.
  - Saved chat: a decorative icon showing the mode, Sparkles (generate) or Pencil (edit the selected ad).

  Because: a "+" that does nothing would be a fake control.
- **Empty state (my choice, as asked).** Centre panel, top to bottom:
  1. `Tag` "AI PRODUCT AD GENERATOR".
  2. Display heading "START A NEW AD", with the body line "Upload a product photo, then describe the ad."
  3. **Upload drop zone:**
     - A `CornerFrame` around a dashed `line-soft` box (radius-panel).
     - A mint icon tile with Upload, like `ActionCard`'s tile.
     - "Drop a product photo", the caption "JPG, PNG or WebP · up to 10 MB", and a secondary `Button` "Choose photo" (a label for a hidden file input).
     - Drag and drop works.
     - Once a photo is chosen, the box shows it as an `ImageTile` with "Replace" and "Remove" buttons.
  4. **Variations:** `ChoicePills` "2" / "4". 4 is disabled when `maxVariations` is 2, with a mint `Tag` "PRO" beside it.
  5. **Composer:** the `lg` `Input` with placeholder "Describe the ad: mood, light, setting…" and a send `IconButton`.
  6. **Pill row:**
     - A yellow `Button` "GENERATE" (Sparkles).
     - The cost line "Uses 2 of your 3 left this month." (from `getUsage`).
     - When fewer remain than the chosen count, the button is disabled and the line reads "Not enough generations left this month."

  The right panel shows an empty preview: a corner-framed sand box with an image icon, "Your ads show up here.", and the vertical barcode. It's hidden on phones, where it adds nothing.
- **Phone layout (derived; the design is desktop only):**
  - **Header:** plan 01's two-row header.
  - **Below `lg` (1024 px):** the sidebar collapses into one row, "+ NEW CHAT" beside a native `<details>` "RECENT CHATS (5)" that expands the same list. No JavaScript needed.
  - **`md`–`lg`:** the conversation and preview sit side by side.
  - **Below `md`:** one column, in the order conversation, then preview (`id="preview"`). Tapping a variation in the conversation selects it and scrolls the preview into view.
  - **Panel heights:** on `lg` and up, panels fill the viewport and the message list scrolls inside its panel. Smaller screens scroll the page.
  - **Tiles:** variation tiles keep 3 per row (2 when there are 2), and the preview thumbnails do the same.
  - **Hidden on phones:** the sidebar barcode, and the preview's vertical barcode, which becomes a short horizontal one.

## Context

- Read:
  - `AGENTS.md`, `prompts/01-design-system.md`, `package.json` and `npm ls`: next 16.4.6, react 19.3.0, tailwindcss 4.3.3, lucide-react 1.81.0. No zod, no Prisma, no Clerk.
  - `app/globals.css`, `app/layout.tsx`, `app/page.tsx`, `next.config.ts` (`cacheComponents: true`).
  - All of `components/ui/*`, `app/design-system/page.tsx`.
- Next.js docs (`node_modules/next/dist/docs/01-app/`):
  - `03-api-reference/03-file-conventions/dynamic-routes.md` ("With Cache Components": without `generateStaticParams`, params are runtime data and need Suspense)
  - `…/loading.md`, `…/error.md` (`retry()` is stable since 16.3), `…/not-found.md`, `…/route-groups.md`
  - `01-getting-started/08-caching.md` (Suspense around uncached data, `connection()` before clocks and random values)
  - `03-api-reference/02-components/image.md` (`remotePatterns`: `search: ''` blocks query strings)
  - `03-api-reference/04-functions/use-pathname.md`
- Skills: none of the Clerk, Cloudinary or Prisma skills apply yet. No calls to their APIs are made.
- Builds on plan 01 (tokens, `components/ui/`).

## Design

- **Principle:** *depend on a contract, not a source* (the repository pattern). Components receive plain view types from `lib/data/types.ts`. Pages get them from functions in `lib/data/` that take `userId`. Today those functions read an in-memory sample store; later they run Prisma queries with the same signatures and return types. The swap touches `lib/data/` only. No component imports from `lib/data/sample/`, and a grep proves it.
- **Data:** no schema, no migration. The view types:

  ```ts
  type AdStatus = "queued" | "running" | "succeeded" | "failed"; // the Generation statuses (invariant 4)
  type AdFormat = "1:1" | "4:5" | "16:9";
  type Rendition = { url: string; downloadUrl: string; width: number; height: number };
  type Ad = { id: string; status: AdStatus; alt: string; formats: Record<AdFormat, Rendition> | null }; // null until succeeded
  type ProductPhoto = { url: string; alt: string };
  type Message =
    | { id: string; role: "user"; createdAt: string; text: string; photo: ProductPhoto | null; editOfAdId: string | null }
    | { id: string; role: "assistant"; createdAt: string; ads: Ad[] };
  type ChatSummary = { id: string; title: string; updatedAt: string; thumbnail: ProductPhoto | null };
  type Chat = { id: string; title: string; selectedAdId: string | null; messages: Message[] };
  type Usage = { used: number; limit: number; maxVariations: number };
  ```

  Functions (`lib/data/chats.ts`, `lib/data/usage.ts`):
  - `listChats(userId): Promise<ChatSummary[]>`, newest first
  - `getChat(userId, chatId): Promise<Chat | null>`
  - `getUsage(userId): Promise<Usage>`
- **Sample chats** (`lib/data/sample/store.ts`), one for each state:

  | ID | Title | What it shows |
  |---|---|---|
  | `chat_perfume` | Perfume Campaign | prompt + photo → 2 done; edit of ad 1 → 1 done (selected) |
  | `chat_sneaker` | Sneaker Launch | prompt + photo → 2 **generating** |
  | `chat_headphones` | Headphone Ad | prompt + photo → 2 **waiting** |
  | `chat_skincare` | Skincare Product | prompt + photo → 1 done, 1 **failed** |
  | `chat_coffee` | Coffee Brand | prompt + photo → 2 done |
  | `chat_other` | (owned by `user_other`) | exists, never visible to the sample user → 404 |

  Usage this month = perfume 3 + sneaker 2 + headphones 2 = 7 of 10, so 3 left.
- **Routes:**
  - `app/(app)/layout.tsx`: the header, with the usage pill in Suspense. Shared later by Pricing and Profile.
  - `app/(app)/(studio)/layout.tsx`: the sidebar (chat list in Suspense) and the page slot.
  - `app/(app)/(studio)/page.tsx`: `/`, a new chat.
  - `app/(app)/(studio)/c/[chatId]/page.tsx` plus `loading.tsx` and `not-found.tsx`.
  - `app/(app)/(studio)/error.tsx`.
  - The starter `app/page.tsx` is deleted, because it would clash with `/`.
- **Flow for `GET /c/chat_perfume`:**
  1. Static shell (header frame, panel frames) → Suspense.
  2. `requireUserId()` (`connection()`; placeholder user).
  3. `getChat(userId, chatId)`, which filters by owner [sample: in-memory; later a transaction-free Prisma read].
     - `null` → `notFound()`.
     - A throw → `error.tsx` with "Try again" (`retry()`).
  4. `<ChatStudio chat usage>` renders on the client: messages, tiles, preview.
  5. Selecting an ad or format is client state. Download is a plain link to `downloadUrl` [network call: browser → image host].

  There are no transactions in this plan.
- **Ad tile per status** (`components/studio/ad-tile.tsx`), square, radius-tile:
  - `queued` "Waiting": sand fill, a small `CornerFrame`, a Clock icon and "WAITING" in display xs.
  - `running` "Generating": mint-soft fill, a teal `Glow` with `motion-safe:animate-pulse`, Sparkles and "GENERATING". No progress bar.
  - `succeeded`: an `ImageTile` inside a `<button aria-pressed>`. When selected, a 2 px teal ring with a 2 px cream offset (the design's selected tile).
  - `failed`: a cream tile with a `danger` border, a TriangleAlert icon, "FAILED", and a secondary small "RETRY" `Button` under the message, which shows the notice.
- **Invariants:**
  - **1 Ownership:** every data function takes `userId` and filters by it. `chat_other` and `chat_nope` both return `null` → the same 404.
  - **6:** selection is presentation state. Pixels are never changed; an edit appears as a new ad (`editOfAdId`).
  - **7:** formats are opaque derived URLs from the data layer.
  - **9:** the only server input is `chatId`, as a lookup key. Client limits live in `lib/validation.ts`, to be shared with the later zod schemas.
  - 2, 3, 4, 5, 8 and 10 are untouched (no credits, jobs or external calls).
- **Failure modes:**
  - A sample function throws: the segment's `error.tsx` shows "Couldn't load this chat." with "Try again" (`retry()`). The header and sidebar stay usable.
  - The chat isn't found or isn't yours: `not-found.tsx` shows "This chat doesn't exist." with a New chat link.
  - No chats: the sidebar shows "No chats yet. Start one with New chat." (checked by emptying the store temporarily).
  - An Unsplash photo is gone: the frame shows its alt text on sand.
  - Download's `dl` isn't honoured: the image opens in a new tab (`target="_blank"`, `rel="noopener"`).
- **Trade-offs:**
  - *Chosen:* view types plus async functions in `lib/data/`, with an in-memory store behind them. *Rejected:* write the Prisma schema now and seed it. That would fix the data model before the design session that owns it (AGENTS.md: change `docs/data-model.md` only with the user). The cost: the later mapping from rows to view types is real work, but it lives in one place.
  - *Chosen:* client state for selection and format. *Rejected:* `?ad=&format=` search params. Those are shareable, but search params are runtime data under Cache Components (more Suspense), and `selectedAdId` belongs in the database anyway.
  - *Chosen:* the phone sidebar as a native `<details>`. *Rejected:* a slide-over drawer. A drawer needs focus trapping and a dialog primitive the design system doesn't have yet.

### Desktop layout at 1440 px (from the design)

- **Page:** `lg:h-dvh` flex column, 24 px padding, 24 px gap between the header and the panels.
- **Header (`AppHeader`):**
  - Logo and wordmark.
  - Links: "CHAT STUDIO →" (active: mint pill with ArrowRight), "PRICING" (Zap icon), "PROFILE" (UserRound icon).
  - Right: the usage pill (mint `Tag`, Zap), then the avatar with chevron, linked to `/profile`.
- **Studio grid:** `lg:grid-cols-[19rem_1fr_30rem]`, 16 px gaps, filling the remaining height. Each panel is a `Panel` (radius-panel, 1 px `line` border) wrapped by a `CornerFrame` `lg` inset 12 px.
- **Sidebar:**
  - A full-width "+ NEW CHAT" link styled `buttonStyles("ghost")`, 48 px.
  - The label "RECENT" (display, `ink-muted`, tracking-label) over a 1 px `line-soft` rule.
  - One row per chat, divided by `line-soft` rules: a 64 px `ImageTile` thumbnail, the title (body, medium) and `<When>` (display xs, `ink-muted`).
  - The active row has a mint fill and radius-tile.
  - A horizontal `Barcode` at the bottom left.
- **Conversation:**
  - A sand `Tag` "AI PRODUCT AD GENERATOR" with a teal Zap.
  - Messages scroll, 24 px apart. Each is a 40 px round avatar (user: mint circle, UserRound; assistant: cream circle with a `line` border and the logo mark) plus a bubble: radius-panel, `line/25` border, padding 16. The text is display-face body and the time is display xs bottom right.
  - User bubbles show the product photo as a 56 px tile, and "EDIT OF AD 1" as a soft `Tag` when `editOfAdId` is set.
  - Assistant bubbles show `statusLine(ads)`, and below it the row of ad tiles indented to the bubble's column.
  - At the bottom: the composer (`Input` `lg`, mode icon, send `IconButton`), then the pill row "GENERATE" (yellow, Sparkles), "EDIT" (Pencil), "RESIZE" (Crop), "NEW CHAT" (Plus, a link to `/`). Edit switches the composer to edit mode for the selected ad, with placeholder "Describe your edit…", and focuses it. Resize opens the preview's ratio pills.
- **Preview:**
  - The selected ad's rendition in a radius-tile frame at the chosen aspect (4:5 by default), with the vertical `Barcode` at the right edge.
  - Below it, thumbnails of that ad's sibling ads, as the same tiles.
  - Then the ratio `ChoicePills` (1:1 / 4:5 / 16:9), shown when Resize is pressed (`aria-expanded`).
  - Then "EDIT" (secondary), "RESIZE" (secondary) and "DOWNLOAD" (yellow, Download icon), a link to the current format's `downloadUrl`.
  - With no finished ad, the preview shows the largest-status tile ("Generating 2 ads · about 30 s", or "Nothing to preview yet: this ad failed.") and Download is disabled.

## Cost

0 generations. No Cloudinary, Clerk or database calls. Unsplash photos load through `next/image`.

## Steps

- [x] 1. Data contract and sample layer: `lib/data/types.ts`, `lib/data/chats.ts`, `lib/data/usage.ts`, `lib/data/sample/{store,photos}.ts`, `lib/auth.ts` (placeholder), `lib/validation.ts` (check: typecheck and lint; the ownership filter itself is proven over HTTP in step 4).
- [x] 2. Design-system extensions: the AppHeader active pill, `Input` `size="lg"`, controlled `ChoicePills`, `ImageTile` `unoptimized` (check: lint, typecheck, and `/design-system` still renders and matches plan 01 apart from the header).
- [x] 3. Routes and shell: `(app)` layout with the header and usage pill, `(studio)` layout with the sidebar, `<When>`, the chat list with its loading and empty states, and deleting `app/page.tsx` (check: `/` → 200, the sidebar lists 5 chats, the pill says 3 left).
- [x] 4. Saved chat: `c/[chatId]` page, loading, not-found and error; message bubbles, ad tiles in all four states, `statusLine`, the preview with resize and download, the composer in generate and edit modes, and the notice (check: each sample chat renders its state; `chat_other` and `chat_nope` → 404; `chat_unreachable` → error with Try again).
- [x] 5. Empty state: upload drop zone, variations, composer, cost line and validation (check: wrong type and 11 MB file each show their errors; a valid input shows the notice).
- [x] 6. Phones: the collapsed sidebar, the stacked panels and scroll-to-preview (check: 390 px emulated, `scrollWidth === 390` on every page).
- [x] 7. Compare with the design at 1440 px and 390 px, list the differences, fix, repeat (check: screenshots and the difference list in Result).
- [x] 8. Final checks: lint, typecheck, build, the raw-value grep, the contract grep (check: outputs in Verification).

## Files

- Create:
  - `lib/auth.ts`, `lib/validation.ts`
  - `lib/data/`: `types.ts`, `chats.ts`, `usage.ts`, `sample/store.ts`, `sample/photos.ts`
  - `app/(app)/layout.tsx`
  - `app/(app)/(studio)/`: `layout.tsx`, `page.tsx`, `error.tsx`, `c/[chatId]/page.tsx`, `c/[chatId]/loading.tsx`, `c/[chatId]/not-found.tsx`
  - `components/studio/`:
    - layout: `studio-panel.tsx`, `chat-nav.tsx` (client), `chat-list-item.tsx`
    - conversation: `message-bubble.tsx`, `ad-tile.tsx`, `status-line.ts`, `composer.tsx` (client)
    - views: `chat-studio.tsx` (client), `preview-panel.tsx`, `new-chat.tsx` (client), `upload-drop.tsx` (client)
    - small parts: `usage-pill.tsx`, `when.tsx` (client), `skeletons.tsx`
- Change:
  - `components/ui/`: `app-header.tsx`, `input.tsx`, `choice-pills.tsx`, `image-tile.tsx`
  - `prompts/README.md`
- Delete: `app/page.tsx`.

## Acceptance criteria

- WHEN a user opens `/` THE APP SHALL show the sidebar, the empty state with upload, variations, prompt and Generate, and an empty preview.
- WHEN a user opens `/c/<id>` for one of their chats THE APP SHALL show its messages, each ad in its status (Waiting, Generating, done image, Failed), and the selected ad in the preview.
- WHEN the chat belongs to another user or doesn't exist THE APP SHALL respond with the same 404 page.
- WHEN the user picks a variation THE APP SHALL highlight it in both the conversation and the preview, and show it large.
- WHEN the user picks 1:1, 4:5 or 16:9 THE APP SHALL reframe the preview, and Download SHALL fetch that format.
- WHEN the user submits an empty prompt, one over 500 characters, a non-JPG/PNG/WebP file or a file over 10 MB THE APP SHALL show the error under that field and start nothing.
- WHEN the input is valid THE APP SHALL say "Sample data: generating isn't connected yet."
- WHEN the data layer throws THE APP SHALL show "Couldn't load this chat." with Try again, and keep the header and sidebar usable.
- WHEN the viewport is 390 px THE APP SHALL show no horizontal scroll, with the sidebar collapsed and the preview below the conversation.
- WHEN the data layer is swapped to Prisma THE APP SHALL need no changes in `components/`, which import only types from `lib/data/types.ts`.

## Verification

- `npm run lint`, `npm run typecheck` and `npm run build` pass.
- curl status codes in dev:
  - `/` → 200
  - `/c/chat_perfume` → 200
  - `/c/chat_other` → 404
  - `/c/chat_nope` → 404
  - `/c/chat_unreachable` → 200 with the error UI
- Screenshots at 1440 × 1100 and 390 (emulated through DevTools `Emulation.setDeviceMetricsOverride`, as in plan 01):
  - `/` (empty state)
  - `/c/chat_perfume` (done), shown side by side with the design, with a list of differences
  - `/c/chat_sneaker` (generating), `/c/chat_headphones` (waiting), `/c/chat_skincare` (failed)
  - At 390, `scrollWidth` is read on each page.
- Interaction (DevTools script): click the second tile → both copies get `aria-pressed="true"`; choose 16:9 → the preview frame's aspect is 16:9 and Download's `href` has `w=1920&h=1080`; submit an empty prompt → an error message.
- `curl -sI "<a downloadUrl>"` shows `content-disposition: attachment`.
- **Proof of the principle:**
  - `grep -rn "lib/data/sample" app components` returns nothing; only `lib/data/*.ts` import the sample store.
  - `grep -rn "from \"@/lib/data/\(chats\|usage\)\"" components` returns nothing; components receive data as props.
- Raw-value grep from plan 01: `grep -rnE '#[0-9a-fA-F]{3,8}\b|rgb\(|\[[0-9]+px\]' app components --include=*.tsx` returns only the palette labels.

## Risks and open questions

- **Unsplash `dl`:** imgix should honour it, but I haven't tested it yet. The fallback is described above.
- **Sample times near a month boundary** can shift the usage count by one chat in the first minutes of the 1st.
- **The placeholder `requireUserId()`** must be replaced before any deployment. The auth plan does that, and `lib/auth.ts` says so.
- **Signed Cloudinary URLs with `next/image`:** the optimizer will fetch and re-serve signed, authenticated URLs. The images plan decides between `unoptimized` and a loader. The `Rendition` contract doesn't change either way.
- **Chakra Petch in message bubbles:** the design draws message text in the display face. It's less readable than Inter at length, so I'll match the design and flag it in the comparison.

## Result

**Shipped** (branch `02-studio`, commits 69e4036 → this one):
- **Studio:** `/` (new chat) and `/c/[chatId]` (saved chat), with loading, not-found and error states.
- **Ad states:** all four (waiting, generating, done, failed), with status text built from the ads' statuses, a header usage pill counted from the sample ledger, the preview with 1:1 / 4:5 / 16:9 and download, and client-side validation.
- **Data layer:** `lib/data/` (types, `listChats`, `getChat`, `getUsage`) over an in-memory sample store, plus a `requireUserId()` placeholder.

**Verified:**
- lint, typecheck and build all pass.
- Every page has `scrollWidth` equal to the viewport at 390, 820, 1024, 1280 and 1440 px.
- Interaction checks pass: selecting an ad marks both copies; 16:9 reframes the preview to 1.778 and the download URL becomes `w=1920&h=1080`; a GIF, an 11 MB file, an empty prompt and a 501-character prompt each show their error; valid input shows the notice.
- The 16:9 download returns `content-disposition: attachment`.

**Differences from the plan, and why:**
- **Not-found is a 200, not a 404.** Under Cache Components the chat page has to stream (params are runtime data), and once streaming starts the status is fixed at 200; Next adds `noindex` (`loading.md` → Status codes). The invariant still holds: in the production build, `chat_other` (someone else's) and `chat_nope` (missing) return identical HTML. The only differences are React's render IDs and stream offsets. Real 404 statuses come with route handlers, which don't stream.
- **The header isn't in `(app)/layout.tsx`.** Reading the URL (`useSelectedLayoutSegment`) in a layout needs a Suspense boundary on dynamic routes. Instead, `app/(app)/_components/site-header.tsx` takes `active`, and each section's layout renders it (the studio passes `"studio"`). The header stays in the static shell, and only the usage number streams in.
- **Breakpoints:** the three-column, viewport-filling studio and the single-row header start at **1280 px**, not 1024. At 1024 the header needs about 1170 px and the conversation column was squeezed to about 160 px. From 768 to 1279 px the studio shows the folded sidebar, then the conversation and preview side by side.
- **Design-system changes beyond the plan:**
  - **`Button`:** `size="sm"` (px-4), so the design's four-pill rows fit on one line.
  - **`Input`:** a `leading` slot, for the "+" that opens the file picker.
  - **`Barcode`:** a `size` prop. A bug: callers' size classes competed with the default `h-44 w-5`, and the default won.
  - **`Avatar`:** 40 px below `md`.
  - **`AppHeader`:** tighter gaps and padding on phones, so the logo, usage pill and avatar share one row.
- **Header avatar:** no chevron. It's a link to `/profile`, not a menu, so a chevron would promise one.
- **Usage pill on phones:** "3 LEFT" without the zap icon (the icon cost the 24 px the row needed).
- **Waiting tile:** `CornerFrame` is `relative`, so positioning it `absolute` collapsed it. It's now wrapped in an absolute box.
- **Panel padding** is 12 px at the sides and 32 px top and bottom, measured from the design. The brackets sit in the corners and never touch content.
- **Retry** is "Retry failed", a small secondary pill under the tiles, which shows the notice.

**Known differences from the design (accepted):**
- **The assistant's text** is status text ("Here are 2 ads."). The design's "Got it… Prefer any specific style or mood?" would imply a language model we don't have.
- **Two variations, not three:** the sample user is on Free (Pro gets 4).
- **No bell, no "…" menus** (no data source), and the usage pill replaces "240 CREDITS".
- **Preview thumbnails** show only when the selected ad's prompt made more than one ad. The perfume chat selects the edit result, which has no siblings.
- **The preview image** fills the width, so a tall panel leaves space between the image and the actions.
- **The logo mark** is plan 01's three strokes; the studio design draws a different mark.
- **The conversation** opens scrolled to the latest message.
- **Placeholder photos** don't match the design's Lumière bottle.

**Placeholder photos** (Unsplash, in `lib/data/sample/photos.ts`):
- Products:
  - perfume `1458538977777-0549b2370168`
  - sneaker `1525966222134-fcfa99b8ae77`
  - headphones `1546435770-a3e426bf472b`
  - skincare `1617897903246-719242758050`
  - coffee `1514432324607-a09d9b4aefdd`
- Ads:
  - perfume `1588405748880-12d1d2a59f75`, `1608528577891-eb055944f2e7`, `1557170334-a9632e77c6e4`
  - skincare `1612817288484-6f916006741a`
  - coffee `1509042239860-f550ce710b93`, `1495474472287-4d71bcdd2085`
- Avatar: `1624996658795-2930ad6e90aa`.
- I passed over photos with prominent brand logos (Chanel, Nike, Versace).

**Pre-existing, not fixed:** `/design-system` logs "two children with the same key, `Disabled`" (from `StateRow` captions).

**One prompt that would have done this in one pass:** "Build the studio from the attached design on sample data behind `lib/data/` (view types, functions take `userId`), with `requireUserId()` as a placeholder. Use Unsplash placeholders without brand logos. Generate, Send and Retry validate and then say generation isn't connected. Pass the header's active section from each layout rather than reading the URL. Use three columns and a single-row header from 1280 px only. Expect streamed not-found pages to be 200 with `noindex`."

## What we learned

A data contract is a seam: when components only ever see view types, the sample store, and later Postgres, is a detail behind four functions. A grep can prove it (components import only `lib/data/types`). Under streaming, "not yours and not found look the same" is a property of the response body, not the status code. The status is fixed when the shell is sent, so we proved the invariant by diffing two production responses rather than reading a number.
