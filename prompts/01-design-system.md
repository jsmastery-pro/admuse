# 01 · Design system

Status: done

<!-- review → approved → done, or dropped. Only the user approves. -->

**Request:** "Build the design system exactly as shown in the attached image. Turn every color, font, size, radius and glow into theme tokens, and every element into a reusable component with its states. Then add a page that shows them all, in development only, so we can compare it with the image on desktop and phone."

## Goal

Every screen we build next (Sign in, Studio, Pricing, Profile) uses one set of tokens and one set of components. Developers open `/design-system` in development and see every token and every component, in every state, laid out like the reference image, at 1440 px and 390 px. In production that URL is a 404.

## Out of scope

- Real screens (Studio, Pricing, Profile, Sign in). The header's links point at their future routes, which 404 for now.
- Clerk theming (`ClerkProvider` variables). That comes with auth. The tokens are named so Clerk can point at them later (`var(--color-ink)`).
- Notifications. The bell exists as an `IconButton` specimen only, because v1 has no notifications data.
- Dark mode. The design is cream only, so the starter's `prefers-color-scheme` block is removed.
- Motion beyond hover and focus transitions.

## Decisions

- **Photos: Unsplash placeholders** (user's choice). There are five: the hero portrait, perfume bottle, white lily, silk and avatar. They all live in `app/design-system/_specimens/photos.ts`, each commented `PLACEHOLDER`. `images.unsplash.com` goes in `images.remotePatterns`. I pick the closest matches while building and list their URLs in Result.
- **Icons: `lucide-react`** (user's choice, new dependency, pinned to the version npm reports, 1.81.0 today). It has the same 2 px rounded stroke as the image.
- **Display face: Chakra Petch** (user's choice; the image's label says Space Grotesk, but the drawn glyphs are square). It has static weights only, so I load 500, 600 and 700. The specimen card names the font we actually load, "Chakra Petch (Display)", not the image's label, so the page never claims something untrue.
- **Body face: Inter** (variable), as labeled.
- **Hex labels and nav labels use the display face.** In the image they share its square shapes.
- **Reset Tailwind's default palette, fonts, text sizes, radii and shadows** (`--color-*: initial` and the like), so only our tokens exist as utilities. Because: a raw `bg-zinc-500` then does nothing, so the "no raw values" rule is enforced by the build, not by memory.
- **Spacing uses Tailwind's 4 px unit, used in steps of 2** (`p-2` = 8, `p-4` = 16, `p-6` = 24, `p-8` = 32, `p-12` = 48). Because: it keeps the 8 pt system shown in the image without inventing names for numbers Tailwind already has. The spacing specimen shows those five steps.
- **No class-merging library.** A 5-line `cx()` in `lib/cx.ts` joins classes; variants are plain objects. Because: no new dependency for a teaching project, and the variant maps stay easy to read.
- **Server components by default.** The radio pills and checkbox are native `<input>`s styled with `peer`/`appearance-none`, so they work without JavaScript and keep native keyboard and screen-reader behavior. Only `PasswordInput` (show/hide toggle) is a client component.
- **The header's right side is a slot** (`actions`). The specimen puts the bell and an avatar there. Later the real layout puts Clerk's `<UserButton />` there, because Clerk owns identity.
- **Hero side links** are in-page anchors: Components → `#components` (buttons row), Tokens → `#tokens` (palette and type), Patterns → `#patterns` (image styles, navigation, other), Guidelines → `#spacing`. The teal bar under them is decorative.
- **Dev-only gate:** the page calls `notFound()` when `process.env.NODE_ENV === "production"`, and it sets `robots: { index: false }`.
- **Starter home page replaced** with a minimal token-styled placeholder (logo, plus a link to `/design-system` in development). Because: the starter uses raw zinc colors and dark mode, which the token reset would break.
- **Housekeeping:** add `.nvmrc` (`24`) and a `typecheck` script (`tsc --noEmit`). AGENTS.md mentions both, and neither exists yet.
- **Phone layout (derived; the design is desktop only):**
  - The header becomes two rows: logo and actions on top, the three nav links underneath, with icons and labels at a smaller size.
  - The hero stacks: title, then image, then side links in a row. The vertical barcode becomes horizontal.
  - Every panel row becomes one column.
  - Swatches go in a 3 + 2 grid.
  - Typography stacks: "Aa", then the font notes, then the scale.
  - The button grid stays 2 columns; pills wrap.
  - Image tiles become 3 equal columns.
  - Section padding drops from 24 to 16.

## Context

- Read: `AGENTS.md`, `package.json`, `npm ls` (next 16.4.6, react 19.3.0, tailwindcss 4.3.3 via `@tailwindcss/turbopack`, typescript 5.9.3), `app/layout.tsx`, `app/globals.css`, `app/page.tsx`, `next.config.ts` (`cacheComponents: true`, `partialPrefetching: true`).
- Docs: `node_modules/next/dist/docs/01-app/01-getting-started/13-fonts.md`, `…/03-api-reference/02-components/font.md` (the `variable` option), `…/02-components/image.md` (`remotePatterns`), `…/03-file-conventions/not-found.md`, `…/04-functions/not-found.md`.
- Font data from `next/dist/compiled/@next/font/dist/google/font-data.json`: Chakra Petch is 300–700 static, Inter is variable 100–900.
- Skills: none of the Clerk, Cloudinary or Prisma skills apply; this plan has no auth, images API or data.
- Earlier plans: none. This is plan 01.

## Design

- **Principle:** *single source of truth.* Every visual decision is a token in `app/globals.css` `@theme`, and every element is one component in `components/ui/`. Pages compose components and never restyle them. Resetting Tailwind's defaults makes the token set the only vocabulary there is.
- **Data:** none. No schema, no migration.
- **Flow:** `GET /design-system` → in production, `notFound()` → 404. In development, it renders a server component page from `components/ui/*` and page-only specimens in `app/design-system/_specimens/`. There are no transactions and no network calls, apart from the browser loading Unsplash placeholders through `next/image`.
- **Invariants:** none of the 10 are touched (no user data, credits or jobs). The rules it applies: "UI: primitives in `components/ui/`; tokens in `app/globals.css` (`@theme`). No raw colors, fonts or radii elsewhere." The approved dependency is `lucide-react`, and the approved host is `images.unsplash.com`.
- **Failure modes:**
  - An Unsplash photo is gone: `next/image` shows the alt text in an empty bordered frame. Only the dev page uses these photos.
  - A token is missing: the utility class produces no CSS, so the screenshot comparison catches it.
  - Turbopack serves stale CSS: delete `.next/dev` and restart (known gotcha).
- **Trade-offs:**
  - *Chosen:* reset Tailwind's defaults, so our tokens are the only utilities. *Rejected:* keep the defaults and police raw values with a lint rule or review. Resetting is stricter and needs no extra tooling. The cost: every new color needs a token first, which is exactly what we want.
  - *Chosen:* native inputs and hand-written components. *Rejected:* a headless library (Radix, React Aria). It would add dependencies for widgets we don't have yet (no dropdowns or dialogs in this plan). We can revisit when a real menu needs focus trapping.
  - *Chosen:* the dev gate inside the page. *Rejected:* a `proxy.ts` rule. The proxy is only an optimistic gate, and the page is where the truth lives.

### Tokens (`app/globals.css`)

From the image's palette:

| Token | Value | Used for |
|---|---|---|
| `--color-cream` | `#FAF6ED` | page and panel background |
| `--color-ink` | `#0B0F1A` | text, primary button, borders of controls |
| `--color-mint` | `#CDEFE4` | Pro tag, selected ratio pill, icon tile, spacing blocks |
| `--color-teal` | `#6ECFC0` | checkbox, AI dot, focus ring, glows, logo, accent bar |
| `--color-yellow` | `#FFD45C` | Action button, active nav item (main action only) |

**Proposed tokens** (they appear in the image but aren't in its palette):

| Token | Value | Used for |
|---|---|---|
| `--color-sand` | `#EFEAE0` | Free tag fill, hover fill on outline controls |
| `--color-mint-soft` | `#E2F4EE` | Ghost button fill |
| `--color-ink-muted` | `#4B5060` | captions ("48 / Bold"), placeholders, descriptions |
| `--color-line` | `#2A2E38` | 1 px panel and control borders |
| `--color-line-soft` | `#D8D2C5` | dividers, the hero's orbit circle and diagonal |
| `--color-danger` | `#C2412D` | input error border and message (needed for the error state) |

Fonts:
- `--font-display` (Chakra Petch 500/600/700) and `--font-sans` (Inter), from `next/font` CSS variables through `@theme inline`.

Text sizes (each with its own line height):

| Token | Size / line height | Used for |
|---|---|---|
| `--text-hero` | 80 / 0.95 | "DESIGN SYSTEM" (phone: 48) |
| `--text-specimen` | 160 / 1 | "Aa" |
| `--text-h1` | 48 / 1.1 | headline |
| `--text-h2` | 24 / 1.2 | panel titles |
| `--text-logo` | 28 / 1 | wordmark |
| `--text-nav` | 18 / 1 | header links |
| `--text-body` | 16 / 1.5 | body text |
| `--text-sm` | 14 / 1.4 | buttons, inputs, nav items |
| `--text-xs` | 12 / 1.3 | captions, tag labels |

Tracking:
- `--tracking-eyebrow` 0.3em ("THE VISUAL LANGUAGE OF ADMUSE")
- `--tracking-label` 0.04em (uppercase nav and buttons)
- `--tracking-display` -0.01em

Radii:

| Token | Value | Used for |
|---|---|---|
| `--radius-media` | 24px | hero image |
| `--radius-panel` | 16px | panels and cards |
| `--radius-tile` | 14px | swatches, image tiles, icon tile |
| `--radius-control` | 10px | icon buttons |
| `--radius-check` | 4px | checkbox |

Pills use the built-in `rounded-full`.

Glows:
- `--shadow-glow` `0 0 48px 8px rgb(110 207 192 / 0.35)`
- `--blur-glow` 18px, for the diagonal mint and teal streaks drawn by `<Glow />`

Focus:
- every interactive component uses `focus-visible:outline-2 outline-offset-2 outline-teal`.

Control sizes (spacing steps):
- buttons, inputs and pills: `h-10` (40 px)
- icon buttons: `size-11` (44 px, the minimum touch target)
- header: `h-18` (72 px). Arbitrary values like `h-[72px]` are not used.

### Components (`components/ui/`) and their states

All interactive components get hover, `focus-visible` and `disabled` (opacity 50 %, `cursor-not-allowed`, no hover change), plus the extra states listed here.

| Component | Variants / props | Extra states |
|---|---|---|
| `Button` (+ `buttonStyles()` for links) | `primary` (ink fill, cream text, sparkles icon), `action` (yellow), `secondary` (ink outline), `ghost` (mint-soft); optional `icon` | pressed (`active:` translate 1 px), `pending` (disabled, `aria-busy`, text changes to what the caller passes, e.g. "Generating…"; no spinner, because status is text) |
| `IconButton` | required `label` (aria-label), `icon` | `pressed` (`aria-pressed`; mint fill, e.g. the heart) |
| `Tag` | `tone`: `mint` / `sand` / `outline`; `icon` or `dot` | static; no interaction |
| `ChoicePills` | `name`, `options`, `defaultValue`; native radio group | selected (mint fill), unselected hover (sand) |
| `Input` | `label` (visually hidden), `icon`, `error` message | focus (teal outline), error (danger border + message, `aria-invalid`) |
| `PasswordInput` (client) | as `Input` | revealed / hidden (eye / eye-off, `aria-pressed`) |
| `Checkbox` | `label` | checked (teal fill, ink check) |
| `Panel` | `title`, optional `aside` ("(8PT SYSTEM)"), `id` | static |
| `ActionCard` | `href`, `icon`, `title`, `description` | hover (sand fill, arrow moves 2 px) |
| `NavItem` | `href`, `icon`, `label`, `active` | active (yellow fill, `aria-current="page"`) |
| `AppHeader` | `active` route, `actions` slot | link active (ink underline bar, `aria-current`); not in the image, so I'll keep it subtle |
| `Logo` | `withWordmark` | static (an inline SVG of three teal slanted leaves) |
| `Avatar` | `src`, `alt`, `withChevron` | hover (ring) |
| `ImageTile` | `src`, `alt`, `aspect` | static |
| `CornerFrame` | wraps children, `size` | static (decorative, `aria-hidden` brackets) |
| `Barcode` | `orientation`, `value` (deterministic bars) | static, `aria-hidden` |
| `Glow` | `tone`: `mint` / `teal`, positioned by `className` | static, `aria-hidden` |

Page-only specimens (`app/design-system/_specimens/`) aren't reusable app UI, so they stay out of `components/ui`: `Swatch`, `TypeScale`, `SpacingScale`, `photos.ts`, `StateRow`. `StateRow` shows each component in default, disabled, selected/pressed and error, with captions. Hover and focus are live: hover or press Tab.

### Page layout at 1440 px (matches the image)

The page is centered at 1392 px wide with 24 px gutters and 24 px gaps between rows.

1. **Header** (`AppHeader`): a bordered rounded panel. Logo and wordmark on the left. In the center, three links, each an icon plus an uppercase display label: Chat Studio (message-circle), Pricing (zap), Profile (user). On the right, a bell `IconButton` and an avatar with a chevron.
2. **Hero** inside a `CornerFrame`, in 3 columns:
   - Left: "DESIGN / SYSTEM" in hero type and the eyebrow "THE VISUAL LANGUAGE OF ADMUSE", over an orbit circle with a diagonal line in `line-soft` and two `Glow` streaks.
   - Center: the hero photo with `radius-media`.
   - Right: the four anchor links, a teal bar and a vertical `Barcode`.
3. **Tokens row** (`#tokens`), columns 5fr / 7fr:
   - **Color Palette:** five swatches, each with name and hex.
   - **Typography:** "Aa" | font notes | H1 / H2 / Body scale, with dividers between.
4. **Components row** (`#components`), columns 1.25fr / 1fr / 1fr / 1fr:
   - **Buttons:** a 2 × 3 grid (Primary, Action, Secondary, Export, Ghost, Add).
   - **Pills / Tags:** Pro, Free, New; AI Enhanced, Generated; 1:1, 4:5, 16:9.
   - **Form Elements:** email, password, Remember me.
   - **Cards / Containers:** an `ActionCard` "Generate Ad / Create product ads with AI."
5. **Patterns row** (`#patterns`), columns 1.3fr / 0.9fr / 1fr / 1fr:
   - **Image Styles:** three tiles.
   - **Navigation:** Home (active), Plan & Billing, Preferences, Sign Out.
   - **Other Elements:** upload, download, edit, delete and heart `IconButton`s, a divider, `CornerFrame`, a horizontal `Barcode`.
   - **Spacing (8PT SYSTEM)** (`#spacing`): mint squares at 8, 16, 24, 32 and 48.
6. **States** (below the image's content, new): one `StateRow` per interactive component, so every state can be seen at once. The image has no such row; it's what "every element with its states" asks for.

## Cost

0 generations. No Cloudinary, Clerk or database calls.

## Steps

- [x] 1. Tooling: add `.nvmrc` (`24`) and the `typecheck` script, and `npm install lucide-react@1.81.0` (check: `npm ls lucide-react`, `npm run typecheck`).
- [x] 2. Tokens and fonts: rewrite `app/globals.css` (reset the defaults, add the tokens above, set the body to cream/ink/sans), load Chakra Petch and Inter in `app/layout.tsx` (title "AdMuse"), and replace the starter `app/page.tsx` (check: `npm run lint && npm run typecheck`, `/` renders cream with the logo).
- [x] 3. Decorative primitives: `lib/cx.ts`, `Logo`, `CornerFrame`, `Barcode`, `Glow`, `ImageTile`, `Avatar` (check: typecheck).
- [x] 4. Controls: `Button`, `IconButton`, `Tag`, `ChoicePills`, `Input`, `PasswordInput`, `Checkbox` (check: typecheck, lint).
- [x] 5. Containers and navigation: `Panel`, `ActionCard`, `NavItem`, `AppHeader` (check: typecheck, lint).
- [x] 6. The page: `app/design-system/page.tsx`, the specimens, `photos.ts`, `images.remotePatterns`, the dev gate and noindex (check: `curl -s -o /dev/null -w '%{http_code}' localhost:3000/design-system` → 200 in dev).
- [x] 7. Compare: screenshot at 1440 and 390 px, list differences from the image, fix and repeat until only the listed known differences remain (check: the screenshots and the difference list in Result).
- [x] 8. Production gate: `npm run build && npm run start`, then `/design-system` → 404 (check: the curl status code).
- [x] 9. Grep for raw values outside `globals.css`: `grep -rnE '#[0-9a-fA-F]{3,8}\b|rgb\(|\[[0-9]+px\]' app components --include=*.tsx` returns nothing; SVGs use `currentColor` (check: the grep output; result: only the five hex labels the palette card prints as text).

## Files

- Create:
  - `.nvmrc`, `lib/cx.ts`
  - `components/ui/`: `button.tsx`, `icon-button.tsx`, `tag.tsx`, `choice-pills.tsx`, `input.tsx`, `password-input.tsx`, `checkbox.tsx`, `panel.tsx`, `action-card.tsx`, `nav-item.tsx`, `app-header.tsx`, `logo.tsx`, `avatar.tsx`, `image-tile.tsx`, `corner-frame.tsx`, `barcode.tsx`, `glow.tsx`
  - `app/design-system/page.tsx`
  - `app/design-system/_specimens/`: `swatch.tsx`, `type-scale.tsx`, `spacing-scale.tsx`, `state-row.tsx`, `photos.ts`
- Change: `package.json`, `package-lock.json`, `app/globals.css`, `app/layout.tsx`, `app/page.tsx`, `next.config.ts`, `prompts/README.md`.

## Acceptance criteria

- WHEN a developer opens `/design-system` in development THE APP SHALL show every section of the reference image in the same order, with matching colors, type, radii, icons and copy.
- WHEN the same URL is requested from a production build THE APP SHALL return 404.
- WHEN the viewport is 390 px wide THE APP SHALL show every section stacked, with no horizontal scroll.
- WHEN a user presses Tab through the page THE APP SHALL show a teal focus outline on every interactive element.
- WHEN a component is disabled THE APP SHALL show it at 50 % opacity and ignore clicks.
- WHEN code outside `app/globals.css` uses a Tailwind default color such as `bg-zinc-500` THE APP SHALL produce no style for it.
- WHEN JavaScript is off THE APP SHALL still let the ratio pills and checkbox be chosen.

## Verification

- `npm run lint`, `npm run typecheck` and `npm run build` pass.
- Dev: `/design-system` → 200. Prod (`npm run start`): `/design-system` → 404.
- Screenshots at 1440 × 1100 and 390 × full page, shown side by side with the image and a list of differences. The Playwright MCP isn't connected in this session; if it still isn't when we build, I'll use headless Chrome through the `chrome-devtools-cli` skill.
- Proof of the principle: temporarily add `bg-zinc-500` to a specimen and show that the built CSS has no `.bg-zinc-500` rule. Then remove it.
- Keyboard: Tab through the header, buttons, pills, inputs and nav, and show a screenshot of the focus ring.

## Risks and open questions

- Chakra Petch is close to the image's square face but not identical. The letter shapes will differ slightly; I'll list that as a known difference, not a bug.
- `--text-sm` and `--text-xs` reuse Tailwind's names on purpose (the defaults are reset), so `text-sm` means our 14 px.
- The `@tailwindcss/turbopack` loader is non-standard. If `--*: initial` resets act differently under it, I'll fall back to resetting only `--color-*` and `--font-*` and report that.
- The Unsplash subjects won't match the image exactly (the visor portrait especially). They're placeholders.

## Result

**Shipped** (commits afa0af0 → this one):
- Tokens in `app/globals.css`, with Tailwind's defaults reset.
- 17 components in `components/ui/`, plus shared `styles.ts` and `lib/cx.ts`.
- `/design-system` in development (404 in production).
- `.nvmrc`, a `typecheck` script and `lucide-react@1.81.0`.

**Differences from the plan, and why:**
- `--text-specimen` is 136 px, not 160. Measured from the image, the "Aa" cap height is about 95 px.
- New token `--text-hero-sm` (48 px). The plan gave the phone hero size but didn't name a token for it.
- `--blur-glow` is 10 px, not 18. At 18 the streaks were too faint next to the image.
- `Tag` gained a `soft` tone (the light border on "AI enhanced" and "Generated"). `IconButton` gained `size="lg"` for the header bell.
- `Avatar` has no hover state of its own. It shows a teal ring through `group` when its parent button is hovered or focused, because an avatar alone isn't interactive.
- Tailwind v4 bug found during verification: `outline-none` sets `--tw-outline-style: none`, so `focus-visible:outline-2` drew nothing. `styles.ts` now states `outline-solid`.
- Screenshots: headless Chrome clamps its window to at least 500 px, so the 390 px shots and the keyboard check use the DevTools protocol (`Emulation.setDeviceMetricsOverride`) through a throwaway Node script in `/tmp`. No dependency was added.

**Placeholder photos** (Unsplash, listed in `app/design-system/_specimens/photos.ts`):
- hero: `photo-1637851496670-2bdc6c548d27`
- perfume: `photo-1458538977777-0549b2370168`
- lily: `photo-1501973931234-5ac2964cd94a`
- silk: `photo-1619043518800-7f14be467dca`
- avatar: `photo-1624996658795-2930ad6e90aa`

**Known differences from the image (accepted):**
- Chakra Petch's glyphs aren't identical to the drawn face.
- "H1 HEADLINE" renders at its true 48 px; the image draws it at about 34 px. So the typography and palette panels are about 60 px taller, and the font notes wrap to two lines.
- The spacing squares are true size; the image draws them about 1.6× larger.
- The action card's description wraps to two lines.
- The tiny tick numbers beside the vertical barcode are left out.
- The photos are placeholders, and the phone layout is derived, since the design is desktop only.

**One prompt that would have done this in one pass:** "Build the attached design system as tokens in `globals.css` (reset Tailwind's defaults) and components in `components/ui/` with every state. Use Chakra Petch and Inter, lucide-react, and Unsplash placeholders. Make `/design-system` development only. Verify at a real 390 px viewport through DevTools emulation (headless Chrome clamps to 500 px) and check that the focus ring computes to a solid outline."

## What we learned

A design system is a source-of-truth problem. When the tokens are the only utilities that exist, "no raw colors" stops being a review comment and becomes something the build enforces. Verification has to measure, not just look: a screenshot hid both a viewport clamped to 500 px and focus rings with no outline style. Reading `scrollWidth` and the computed `outline-style` caught them.
