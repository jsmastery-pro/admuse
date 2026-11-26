# 03 · Auth (Clerk sign-in, sign-up, gate and account menu)

Status: done

<!-- review → approved → done, or dropped. Only the user approves. -->

**Request:** "Add sign in and sign up with Clerk using the clerk skills. Build both pages from the attached designs with Clerk's own components styled with our tokens, with email and password and Continue with Google. Send signed out visitors to sign in on every page except pricing, check the user again inside every server action, and add an account menu at the bottom of the sidebar."

## Goal

A visitor who isn't signed in and opens any AdMuse page except `/pricing`, `/sign-in` or `/sign-up` lands on `/sign-in`, and returns to the page they asked for afterwards. There they sign in with email and password or with Google, or follow "Sign up" to create an account the same two ways. Both pages look like the attached designs: a framed two-column layout with a product photo, a mint "SIGN IN"/"SIGN UP" tag, a large display headline and a pill form. The form is Clerk's own `<SignIn />`/`<SignUp />` themed with our tokens. Signed in, the studio shows their name and photo in an account menu at the bottom of the sidebar, below 1280 px in the header. From that menu they manage their account or sign out. Every page, layout, route handler and server action gets the real Clerk user id from `requireUserId()`, and a check script fails the build if a server action or route handler forgets to call it first.

## Out of scope

- **Pricing and Profile pages.** `/pricing` is on the allow-list but still 404s. The menu's "Manage account" opens Clerk's profile modal until the Profile plan builds `/profile`.
- **Clerk Billing, plans, `lib/entitlements.ts`.** Usage still shows the sample Free limits.
- **The `User` row.** It's inserted with the first write, and nothing writes yet (no database).
- **Webhooks.** We never copy Clerk data, so there's nothing to sync.
- **Notifications.** The designs' bell has no data source in v1 (as in plan 02). It's left out.
- **Terms of Service and Privacy pages.** See Risks: the consent checkbox needs them.
- **Production instance and deployment.** Dev instance only. Clerk's test gateway and shared Google credentials are fine for dev.

## Decisions

- **Photos: Unsplash placeholders** *(user's choice)*. Two unbranded photos, mint-toned: headphones (sign-up) and a perfume bottle (sign-in). They live in `components/auth/photos.ts`, marked `PLACEHOLDER`. The host is already allowed. I pick them in step 4, check each with `curl -I`, and list their IDs in Result. No brand names on the bottle (the design's "LUMIÈRE" is not reproduced).
- **Clerk app: keyless, from `npx -y clerk@latest init`** *(user's choice)*. It creates a claimable dev app and writes temporary keys to `.env.local`. I move them to `.env` without printing them (AGENTS.md gotcha). I review `init`'s diff and keep only what this plan lists; anything else it writes is reverted. To change sign-in settings you claim the app with `npx -y clerk@latest auth login` (see You need to).
- **Form fields: Clerk's** *(user's choice)*.
  - Sign-up: First name and Last name side by side, both required, then Email, Password.
  - No Confirm password. The show-password toggle covers typos.
  - No Remember me. Session length is set in Clerk.
  - Sign-in: Email, Password, "Forgot password?" (Clerk's link).
- **Account menu: Clerk's `<UserButton />`** *(user's choice)*.
  - From 1280 px it sits at the bottom of the sidebar with the user's name (`showName`), and the header has no avatar.
  - Below 1280 px the sidebar folds away, so the same menu takes the header avatar's slot (avatar only).
  - The placeholder avatar photo is removed from the header. `Avatar` stays in the design system.
  - Its items are Clerk's defaults: Manage account (profile modal) and Sign out. After sign-out Clerk goes to `/sign-in`.
- **`@clerk/nextjs@7.10.10`** (current, Core 3). Its peers accept next 16.4.6 and react 19.3.0. It's the only new dependency. No `@clerk/ui`: we theme with variables and classes, not a prebuilt theme.
- **`proxy.ts` is the optimistic gate; `requireUserId()` is the real check** (AGENTS.md, Who owns what).
  - The proxy runs `clerkMiddleware()`. For a path not on the allow-list (`/sign-in`, `/sign-up`, `/pricing` and their sub-paths) it redirects signed-out requests to sign-in with a return URL.
  - The allow-list is a plain `startsWith` function, not `createRouteMatcher`: the Clerk skill says it's deprecated in v7.
  - `requireUserId()` becomes `(await auth.protect()).userId`. Signed out, a page redirects to sign-in, a server action gets 401 and a route handler gets 404. The `connection()` call goes: `auth()` reads the request headers, which is already per-request data.
- **"Check the user again inside every server action" becomes a check script**, because today there are no server actions or route handlers to edit. `npm run check:auth` uses the TypeScript compiler AdMuse already has (no new dependency). For every file starting with `"use server"` and every `route.ts`, it checks that each exported function's first statement awaits `requireUserId()`, and fails if one doesn't. It passes today with 0 files, and will catch the first action that forgets.
- **Signed-out header on the auth pages, as drawn.** `AppHeader` gets `variant="public"`: links STUDIO (lucide `Box`) and PRICING (lucide `Tag`), no active link, no actions. The signed-in header keeps Chat Studio, Pricing, Profile. Studio sends a signed-out visitor back to sign-in, which is honest.
- **Our headline, Clerk's form.** The page renders the tag, headline and subtitle. Clerk's own header (logo, "Sign in to AdMuse") is hidden on the first step only. On later steps (the email code, the second factor) Clerk's header stays, so "Verify your email" still explains the screen.
- **Copy through Clerk's `localization` prop** on `ClerkProvider`:
  - placeholders "Email address", "Password", "First name", "Last name", with labels visually hidden (the design shows placeholders only; the labels stay for screen readers);
  - sign-in footer "New to AdMuse?" + "Sign up"; sign-up footer "Already have an account?" + "Sign in".
- **Social button at the bottom, full-width** (`socialButtonsPlacement: "bottom"`, `socialButtonsVariant: "blockButton"`), with Clerk's "OR" divider between, as drawn.
- **`elevation: "flush"`** so Clerk's card has no border, shadow or padding of its own and sits in our column.
- **Tailwind classes win over Clerk's** through `cssLayerName: "clerk"` and `@layer theme, base, clerk, components, utilities;` at the top of `globals.css` (Clerk docs, Bring your own CSS).
- **Theming split** (AGENTS.md gotcha): `variables` on `ClerkProvider` point at tokens (`var(--color-ink)`…). `elements` classes go on each `<SignIn />`/`<SignUp />` from one shared `components/auth/appearance.ts`, so they don't leak into the profile modal. The `UserButton` gets its own small set. Fonts point at `var(--font-inter)`, because `@theme inline` emits no `--font-sans` variable at runtime.
- **Sample data follows the signed-in user** (sample-only, deleted with `lib/data/sample/`). Real Clerk ids never match `"user_sample"`, so every real user would see an empty studio until the database plan. Instead, the sample store treats whoever is asking as the owner of the sample chats. `chat_other` stays `user_other`'s, so "not yours = not found" is still testable. The filter by `userId` in `lib/data/` doesn't change. Trade-off: two test users see the same sample chats, which is fine for sample data.
- **`/design-system` stays behind sign-in**, like every page not on the allow-list. The allow-list is exactly AGENTS.md's.
- **Env:** `.env.example` (new, tracked: `.gitignore` gets `!.env.example`) names `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`, `CLERK_SECRET_KEY`, `NEXT_PUBLIC_CLERK_SIGN_IN_URL=/sign-in`, `NEXT_PUBLIC_CLERK_SIGN_UP_URL=/sign-up`, `NEXT_PUBLIC_CLERK_SIGN_IN_FALLBACK_REDIRECT_URL=/`, `NEXT_PUBLIC_CLERK_SIGN_UP_FALLBACK_REDIRECT_URL=/`.
- **Phone layout (derived; the designs are desktop):** see Design.

## Context

- `AGENTS.md`; `prompts/01-design-system.md`, `prompts/02-studio.md`; `package.json` (next 16.4.6, react 19.3.0, tailwind 4.3.3, no Clerk); `next.config.ts` (`cacheComponents: true`).
- Code: `lib/auth.ts`, `lib/data/{chats,usage}.ts`, `lib/data/sample/store.ts`, `app/layout.tsx`, `app/(app)/layout.tsx`, `app/(app)/_components/site-header.tsx`, `app/(app)/(studio)/layout.tsx`, `components/ui/{app-header,avatar,button,input,password-input,checkbox,corner-frame,tag,logo,styles}.tsx`, `app/globals.css`. No `proxy.ts`, no `"use server"` files, no route handlers yet.
- Skills: `clerk`, `clerk-setup`, `clerk-nextjs-patterns` (+ `references/server-actions.md`, `references/middleware-strategies.md`), `clerk-custom-ui`.
- Docs: Clerk appearance [overview](https://clerk.com/docs/nextjs/guides/customizing-clerk/appearance-prop/overview), [variables](https://clerk.com/docs/nextjs/guides/customizing-clerk/appearance-prop/variables), [options](https://clerk.com/docs/nextjs/guides/customizing-clerk/appearance-prop/options), [bring your own CSS](https://clerk.com/docs/nextjs/guides/customizing-clerk/appearance-prop/bring-your-own-css), [sign-up and sign-in options](https://clerk.com/docs/guides/configure/auth-strategies/sign-up-sign-in-options). `npm view @clerk/nextjs` (7.10.10 and its peers). In step 1 I read the installed package's types for `localization` keys and `UserButton` props, and trust them over the docs.

## Design

- **Principle:** *defense in depth, with one source of truth for identity.* The proxy is a fast, optimistic gate that keeps signed-out visitors off app pages; it's a convenience and can be wrong (a path it forgets, a server action called by id). The real check is `requireUserId()` at every entry point, and the check script makes "every entry point" something the build proves instead of something we remember. Clerk owns who the user is; AdMuse only ever holds the id.
- **Data:** none. No tables, no migration. `lib/data/sample/store.ts` takes the viewer's id (sample-only).
- **Flow, signed-out visitor opens `/c/chat_perfume`:**
  1. `proxy.ts`: `clerkMiddleware` reads the session cookie, verifies it locally [no network call in the common case; Clerk refreshes keys occasionally]. Not on the allow-list and not signed in → 307 to `/sign-in?redirect_url=…`.
  2. `/sign-in` renders our frame and Clerk's `<SignIn />` in Suspense.
  3. The browser talks to Clerk [network call, browser → Clerk's Frontend API]: password, or Google OAuth round-trip. Clerk sets the session cookie.
  4. Clerk redirects to `redirect_url`. The proxy lets it through. The page's `requireUserId()` → `auth.protect()` returns the user id. `lib/data/` filters by it.
- **Flow, server action (future):** POST to a page path → proxy (same gate) → action → `await requireUserId()` first → validate → scope by `userId`. The check script enforces the first line.
- **Invariants:**
  - 1 (ownership): strengthened. `userId` is now a real Clerk id, and every `lib/data/` read already filters by it. `chat_other` still 404s.
  - 9 (validate at every boundary): unchanged; Clerk validates credentials, and no new input reaches our server.
  - 10 (timeouts): the only new server-side call is Clerk's session verification inside the SDK. It's local JWT verification; I note that we don't wrap the SDK (Risks).
  - 2–8 untouched: no credits, jobs or images.
- **Failure modes:**
  - Clerk's Frontend API down: the sign-in form can't load or submit. The page still renders our frame; Clerk shows its own error. Signed-in users with a valid cookie keep working until the token needs a refresh (about a minute).
  - Keys missing or wrong: `clerkMiddleware` throws on every request. `npx -y clerk@latest doctor` reports it. `.env.example` names what's needed.
  - The proxy misses a path (a new route outside its matcher, a server action): `requireUserId()` still refuses. Proven in Verification.
  - A signed-in user's session expires mid-use: the next request is redirected to sign-in and comes back.
- **Trade-offs:**
  - *Chosen:* Clerk's prebuilt `<SignIn />`/`<SignUp />` themed with tokens. *Rejected:* custom forms with `useSignIn`/`useSignUp` and our `Input`s. They'd match the design to the pixel (one Full name field, field icons, "Sign In"/"Create account" button text, Remember me), but we'd own every step Clerk already handles: email codes, Google, second factors, password rules, bot protection, error copy. Prebuilt keeps auth Clerk's job; the price is the differences listed under Risks.
  - *Chosen:* allow-list in the proxy (everything private by default). *Rejected:* a deny-list of private paths. A new page would be public until someone remembers to add it.

### Desktop layout at 1440 px (from the designs)

- **Page:** cream. The `(auth)` layout reuses the app frame (`max-w-360`, `p-6`, gap 24 → the main area starts about 72 px below the header; it uses `gap-6` plus `mt-12` on the frame).
- **Header:** `AppHeader variant="public"`: the existing frame (radius-panel, `border-line`, `h-18`), logo left, links centred: Box + STUDIO, Tag + PRICING (display, uppercase, `text-nav`, `tracking-label`). No bell.
- **Frame:** one `CornerFrame size="lg"` around both columns, plus a second `CornerFrame size="lg"` around the left column, so brackets mark the outer corners and the divider, as drawn. Two columns about 675 px and 655 px wide, `gap-5`.
- **Photo column:** the photo fills the column with a 12 px inset from the brackets, `rounded-media`, `object-cover`, about 650 × 820. Top right, inset 28 px: a glass card, `rounded-panel`, `border border-cream/60`, `bg-mint-soft/70`, `backdrop-blur-glow`, padding 28 × 24, display `text-lead` ink, max width 13rem, with an 80 × 4 px teal bar `rounded-full` under the text. Copy: sign-up "Turn products into stunning ads"; sign-in "Turn your products into stunning ads with AI".
- **Form column:** content max width 35rem, left-aligned, vertically centred. Behind it, decorative and `aria-hidden`: one large thin circle (`border-line-soft`, about 520 px across, partly off the column) and one 1 px diagonal hairline, as drawn.
  - Tag: `Tag tone="mint"` "SIGN UP" / "SIGN IN".
  - Headline: display bold, proposed token `text-display` (64 px / 1.05), `tracking-display`, mt-6. Sign-up "Create your AdMuse account"; sign-in "Continue with AdMuse".
  - Subtitle: display medium, proposed token `text-lead` (20 px / 1.4), `text-ink-muted`, mt-3. Sign-up "Start creating polished product ads in minutes."; sign-in "Sign in to create, edit, and generate product ads with AI."
  - Clerk form, mt-8. Its elements:
    - inputs: `h-12 max-h-none rounded-full border-line bg-cream px-6 text-body`, placeholder `text-ink-muted`, teal focus ring (`focusRing`), `aria-invalid` red border; vertical gap 16. First and last name share a row.
    - show-password button: ink eye icon at the right end.
    - "Forgot password?": Inter `text-sm`, ink, underlined, offset 4.
    - checkbox (consent, if enabled): 20 px, teal when checked, `rounded-check`.
    - primary button: `h-14 w-full rounded-full bg-ink text-cream`, Inter `text-lead` medium, sentence case, hover `bg-line`.
    - divider: `line-soft` hairlines, "OR" Inter `text-body` `text-ink-muted`.
    - Google button: `h-14 rounded-full border border-ink bg-transparent`, Clerk's Google mark, Inter `text-lead` medium, hover `bg-sand`.
    - footer: centred, Inter `text-lead` `text-ink-muted`, then the link as a pill: `h-10 rounded-full bg-mint px-5 text-ink`, no underline, hover `bg-teal`.
- **Sign-up** puts the photo left and the form right; **sign-in** mirrors it.

### Account menu

- **Sidebar, from 1280 px:** last row of the sidebar, under the barcode, separated by a `border-t border-line-soft` and `pt-4`. `<UserButton showName />`: 40 px avatar with the teal hover/focus ring of `Avatar`, the name in display `text-sm` medium uppercase `tracking-label`, full-width trigger with `rounded-control` and `hover:bg-sand`.
- **Header, below 1280 px:** `<UserButton />` avatar only, 40 px (48 px from `md`), in the header's `actions` after the usage pill, wrapped in `xl:hidden`.
- **Popover:** `rounded-panel border border-line bg-cream`, items Inter `text-sm`. The profile modal keeps Clerk's styling with our variables only (no `elements`), as the gotcha says.
- While Clerk loads, the slot reserves its size (a 40 px `bg-sand` circle) so the row doesn't jump.

### Phone and tablet (derived; the designs are desktop)

- Below `lg` (1024 px): one column. The photo column is hidden: on a phone it would push the form below the fold, and it carries no information. The outer frame stays around the form.
- Headline drops to `text-h1` (48 px / 1.1) below `md`. Form width is the column width.
- The header follows plan 02: links in a row under the logo.
- At 390 px nothing scrolls sideways (`scrollWidth` = 390).

### Proposed tokens

- `--text-display: 64px; --text-display--line-height: 1.05;` (auth headline; between `h1` 48 and `hero` 80)
- `--text-lead: 20px; --text-lead--line-height: 1.4;` (auth subtitle, form buttons, glass card)

Everything else maps to existing tokens: colors cream, ink, ink-muted, mint, mint-soft, teal, sand, line, line-soft, danger; radii media, panel, control, check, full; `blur-glow`.

## Cost

0 generations. No Cloudinary calls. Clerk's dev instance is free.

## Steps

- [x] 1. Install and wire Clerk: `npx -y clerk@latest init` (keyless), review its diff, keep `@clerk/nextjs@7.10.10`, move keys to `.env`, add `.env.example` and its `.gitignore` exception. `ClerkProvider` inside `<body>` with `variables`, `options`, `localization`, `cssLayerName`; the layer order in `globals.css`; the two tokens. Read the installed types for `localization` and `UserButton`. (check: `npx -y clerk@latest doctor`, lint, typecheck)
- [x] 2. Clerk instance settings: `npx -y clerk@latest config pull`, then preview with `config patch --dry-run` and apply: email + password, Google, first and last name required, username and phone off. (check: `config pull` shows them. If the keyless app refuses changes until it's claimed, I stop and ask you to claim it.)
- [x] 3. Gate and real check: `proxy.ts` with the allow-list; `requireUserId()` on `auth.protect()`; the sample store follows the viewer. (check: `curl -sI /` → 307 to `/sign-in?redirect_url=…`; `curl -sI /pricing` → not redirected (404); `/sign-in` → 200)
- [x] 4. Auth pages: `app/(auth)/layout.tsx`, `sign-in/[[...sign-in]]/page.tsx`, `sign-up/[[...sign-up]]/page.tsx` (each Clerk component in Suspense); `components/auth/{auth-shell,appearance,photos}.ts(x)`; `AppHeader variant="public"`; pick and check the two photos. (check: both pages render; screenshots at 1440 and 390)
- [x] 5. Account menu: `app/(app)/_components/account-menu.tsx` in the sidebar (from `xl`) and the header (below `xl`); placeholder avatar removed. (check: signed in as the test user, the menu shows the name; Sign out lands on `/sign-in`)
- [x] 6. `npm run check:auth`: `scripts/check-auth.mjs` and the `package.json` script. (check: passes on the repo; a throwaway `"use server"` file without `requireUserId()` makes it fail, then is deleted)
- [x] 7. Compare both pages and the sidebar with the designs at 1440 px and 390 px, list differences, fix, repeat. (check: screenshots and the difference list in Result)
- [x] 8. Full verification and close-out.

## Files

- Create: `proxy.ts`, `.env.example`, `app/(auth)/layout.tsx`, `app/(auth)/sign-in/[[...sign-in]]/page.tsx`, `app/(auth)/sign-up/[[...sign-up]]/page.tsx`, `components/auth/auth-shell.tsx`, `components/auth/appearance.ts`, `components/auth/photos.ts`, `app/(app)/_components/account-menu.tsx`, `scripts/check-auth.mjs`.
- Change: `package.json` (+ lock), `.gitignore`, `app/layout.tsx`, `app/globals.css`, `lib/auth.ts`, `lib/data/chats.ts`, `lib/data/usage.ts`, `lib/data/sample/store.ts`, `components/ui/app-header.tsx`, `app/(app)/_components/site-header.tsx`, `app/(app)/(studio)/layout.tsx`, `prompts/README.md`.

## Acceptance criteria

- WHEN a signed-out visitor opens `/`, `/c/<anything>` or `/design-system` THE APP SHALL redirect to `/sign-in` with the original URL as `redirect_url`.
- WHEN a signed-out visitor opens `/pricing`, `/sign-in` or `/sign-up` THE APP SHALL NOT redirect.
- WHEN a visitor signs in or signs up with email and password, or with Google, THE APP SHALL return them to `redirect_url`, or `/` without one.
- WHEN a request reaches a page, layout, route handler or server action without a session, even past the proxy, `requireUserId()` SHALL refuse it before any data is read.
- WHEN a server action or route handler's exported function doesn't start by awaiting `requireUserId()` THE `check:auth` script SHALL fail and name it.
- WHEN a signed-in user opens the studio at 1280 px or wider THE APP SHALL show their account menu at the bottom of the sidebar and none in the header; below 1280 px, in the header.
- WHEN they choose Sign out THE APP SHALL end the session and show `/sign-in`.
- WHEN a signed-in user opens `/c/chat_other` THE APP SHALL show the same not-found body as `/c/does-not-exist`.
- THE sign-in and sign-up pages SHALL match their designs at 1440 px except the differences listed in Result, and SHALL NOT scroll sideways at 390 px.

## Verification

- `npm run lint`, `npm run typecheck`, `npm run build`, `npm run check:auth`, `npx -y clerk@latest doctor`.
- `curl -sI` signed out: `/`, `/c/chat_perfume`, `/design-system` → 307 to `/sign-in?redirect_url=…`; `/pricing` → 404, no redirect; `/sign-in`, `/sign-up` → 200.
- **The principle (the gate is optimistic):** locally and uncommitted, add `/` to the proxy allow-list, `curl -s /` signed out: the body carries the sign-in redirect and contains none of the sample chat titles ("Perfume Campaign"…). Revert, `git diff` clean.
- **The check script bites:** a throwaway `app/_probe/actions.ts` with `"use server"` and an exported action that skips `requireUserId()` → `check:auth` fails naming it; delete it.
- Browser (headless Chrome, chrome-devtools CLI): one test user created with `npx -y clerk@latest users create --email admuse+clerk_test@example.com` and a random password (verification code 424242). Sign in → studio with sample chats and the account menu at the bottom of the sidebar at 1440; in the header at 390; Sign out → `/sign-in`. `/c/chat_other` and `/c/does-not-exist` bodies compared.
- Google: the button starts Clerk's OAuth redirect (the URL leaves for `accounts.google.com`). Finishing it needs a real Google account, so you do that one (Test it yourself).
- Clerk: the test user listed by `npx -y clerk@latest users list`.
- Screenshots at 1440 px and 390 px of `/sign-in`, `/sign-up`, `/` (signed in), side by side with the designs, with the difference list.

## Risks and open questions

- **Terms checkbox needs real Terms and Privacy URLs.** Clerk's consent setting links to your pages, and AdMuse has none (v1 has five screens). I won't point it at made-up pages. Until you give me two URLs, sign-up has no consent checkbox. With them, it's one setting (`config patch`) plus `termsPageUrl`/`privacyPageUrl`.
- **Known differences from the design (Clerk's components):**
  - no icons inside the fields (Clerk's inputs take no adornments);
  - the button reads Clerk's "Continue", not "Sign In"/"Create account": Clerk's `formButtonPrimary` text is shared by both flows (I'll check the installed localization keys for a per-flow one);
  - First and Last name instead of Full name; no Confirm password; no Remember me;
  - "Forgot password?" sits above the password field (in Clerk's label row), not beside Remember me;
  - Clerk may ask for the password on a second step rather than with the email. I'll match whichever it does and note it;
  - the dev instance shows Clerk's "Development mode" badge and "Secured by Clerk" in the footer. They go away in production, depending on the Clerk plan. I won't hide them with CSS.
- **Hiding Clerk's header on the first step only** relies on Clerk's step class on the card (`cl-signIn-start`, `cl-signUp-start`). I'll confirm the class in the rendered DOM. If it isn't there, I hide our headline on later steps instead.
- **Bot protection** (Clerk's CAPTCHA) may block sign-ups from headless Chrome. I sign in with the CLI-created test user instead of signing up in the automated browser, and you test sign-up by hand.
- **Clerk SDK timeouts:** we don't wrap Clerk's server calls in our own timeout (invariant 10). Session checks are local JWT verification; the SDK only fetches keys occasionally. I'll note it as a follow-up for the billing plan, which makes real Backend API calls.
- **The keyless app expires if never claimed.** Claim it before you rely on it.

## Result

Shipped as planned, in three commits (`22cd72f` plan, `59f1eec` steps 1–6, `42b51f4` design fixes). Steps 3–6 went into one commit, not one each: `git add -A` picked them up together.

**What shipped**
- `@clerk/nextjs@7.10.10`. Keyless dev app from `clerk init`, claimed by the user, renamed "AdMuse" (Platform API `PATCH /platform/applications/{id}`; it shows in verification emails). First and last name made required with `clerk config patch` (dry run first). Email + password and Google were already on.
- `proxy.ts`: an allow-list with a private default. `requireUserId()` = `(await auth.protect()).userId`. The sample chats follow the viewer; `chat_other` stays someone else's.
- `/sign-in` and `/sign-up` in `app/(auth)/`, Clerk's components inside `AuthShell`. `AppHeader variant="public"`. `AccountMenu` (Clerk `UserButton`): sidebar from 1280 px, header below.
- `npm run check:auth`, also run as `prebuild`, so `npm run build` fails when an action forgets the check. That's what the Goal promised; the Steps had only listed the script.
- Tokens `text-display` (64/1.05) and `text-lead` (20/1.4).

**Different from the plan**
- **Keys:** `init` wrote `.env.local`. I renamed it to `.env` without reading it, and claiming the app kept the same keys.
- **Clerk's hidden wrappers:** the gap between fields and the gap between label row and input sit on unkeyed `cl-internal-*` divs. They're reached from keyed parents (`form: "[&>div]:gap-4"`, `formField: "[&>div]:gap-0"`). The arrow after "Continue" has a stable class (`cl-buttonArrowIcon`) but no element key, so it's hidden from `formButtonPrimary`.
- **Testing ran on `next start` (port 3005), not the dev server.** The user's dev server on 3001 had been running since before this plan. Turbopack served the old header, the old CSS and, most importantly, the old placeholder `requireUserId()`. The proof below shows why that matters.
- **Sign-in is two steps** (email, then password) and Clerk's new-device check adds an email code (`client-trust`). Clerk's header stays on those later steps.

**Verification**
- lint, typecheck, build (with `prebuild` check), `check:auth`, `clerk doctor`: pass.
- Signed out (production build): `/`, `/c/chat_perfume`, `/design-system` → 307 `/sign-in?redirect_url=…`; `/pricing` → 404; `/sign-in`, `/sign-up` → 200.
- **The principle, with `/` added to the allow-list (uncommitted, reverted):**
  - production build: 200 with `NEXT_REDIRECT` to sign-in, 0 chat titles in the body;
  - the stale dev server: the chat list *was* in the body. It was still running the old placeholder that returned the sample user for everyone. A stale process is a real way to run old auth code.
- `check:auth` on a throwaway `"use server"` file: `forgetsTheCheck` named, exit 1; `checksFirst` passes. File deleted.
- Browser as `admuse+clerk_test@example.com` (Ada Muse):
  - the sign-in flow returns to `/c/chat_perfume`;
  - the menu is in the sidebar at 1440 (header trigger width 0) and in the header at 390 (40 px, sidebar 0);
  - Manage account / Sign out → `/sign-in`, then `/c/chat_perfume` redirects again;
  - `/c/chat_other` and `/c/does-not-exist` bodies are equal (41,157 characters each, scripts stripped), and nothing of `chat_other` leaks.
- Google: the button lands on `accounts.google.com/v3/signin/identifier`.
- `scrollWidth` = 390 on `/sign-in`, `/sign-up` and `/` at 390 px.

**Photos (PLACEHOLDER, Unsplash):**
- sign-up: `1792779575776-ed17670deddf` (mint headphones);
- sign-in: `1594125311687-3b1b3eafa9f4` (clear unbranded bottle).

Every candidate bottle closer to the design carried a brand name.

**Known differences from the designs (accepted)**
- Clerk's: no icons in the fields; "Continue" instead of "Sign In"/"Create account" (no per-flow key in the installed localization types); First + Last name, no Confirm password, no Remember me; sign-in asks for the password on a second step; "Forgot password?" sits above the password field on the right; a "Last used" badge; "Secured by Clerk" and "Development mode" in dev.
- No Terms checkbox: there are no Terms or Privacy pages yet.
- No bell (no data source).
- The "SIGN IN"/"SIGN UP" tag is `Tag` md (32 px). The design draws it about 40 px.
- The glass card reads darker over the sign-in photo than in the design, because that photo is darker.

**Not caused by this plan:** two sample chat thumbnails showed as broken once under `next start`; both URLs return 200 directly (a passing optimizer hiccup).

**One prompt that would have done this in one pass:** "Add Clerk from the designs with `<SignIn />`/`<SignUp />` inside our own frame and headline, themed with token variables on the provider and element classes per component. Hide Clerk's header only on the start step. Gate with a proxy allow-list, make `requireUserId()` `auth.protect()`, and enforce it with a check script run as `prebuild`. Put `UserButton` in the sidebar from 1280 px and in the header below. Verify on a fresh `next build && next start`, never on a dev server older than the change."

## What we learned

A gate in front (the proxy) and a check at every door (`requireUserId()`) fail in different ways, so together they cover each other. We saw it here: with the proxy bypassed, the fresh code refused the request, while a dev server running yesterday's code leaked. A rule you can only remember ("check the user first") becomes a rule the build proves once a script reads the code for it, so the first server action that forgets fails before it ships.
