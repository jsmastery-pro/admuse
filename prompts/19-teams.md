# 19 · Teams

Status: done

**Request:** "Let's rearrange lessons, do organization after edits and then background thing and then billing. Also implement clerk organization feature with team pricing and such. And create update those lessons in recording doc too"

Answers in the question panel: the "background thing" is Headline, sizes and download; Team is $49 a month, 5 seats, 600 shared generations and every Pro feature; everyone in a team sees every team chat; a team can be created and invite people for free, but generating needs the Team plan.

## Goal

A signed-in user can create a team, invite up to 4 teammates, and switch between "Personal" and the team from the studio sidebar. Inside a team, every member sees and continues the same chats (each prompt shows who sent it), uploads and ads belong to the team, and generations come from one shared monthly pool. A team admin buys the Team plan ($49/month: 600 shared generations, 4 variations, HD downloads, full history) from /pricing or the team's settings. A team without the plan can invite people but can't generate. Personal accounts work exactly as today.

## Out of scope

- **Deleting a team.** Clerk's "admins can delete" setting is turned off, so a team can't disappear and leave rows and files behind. A follow-up plan adds our own Delete team (tombstone, files, rows, then the Clerk organization) together with webhooks.
- Webhooks of any kind (Dashboard deletions, subscription events).
- Moving a chat between Personal and a team.
- Custom roles or permissions. We use Clerk's two default roles.
- Verified domains, enterprise SSO, per-seat pricing (Clerk Billing has fixed-price plans with a seat cap).
- Course docs. The playbook and recording doc are rearranged and rewritten after this plan is built, from what actually shipped (see "Course docs" below).

## Decisions

- **Clerk Organizations, Membership optional.** Personal accounts stay. The default, "Membership required", sends every signed-in user through choosing an organization and turns off personal accounts, which breaks the solo flow.
- **Words.** "Team" in the interface, "organization" only where Clerk's API says so, "workspace" in our code and schema: a workspace is either a person's Personal space or a team.
- **Everything belongs to a workspace.** A new `Workspace` row (id = the Clerk user id for Personal, the Clerk organization id for a team). Chats, messages, assets, generations and the monthly counter get a `workspaceId`; that is what every ownership check uses. `userId` stays on chats, messages, assets and generations, and now means only who did it.
- **The workspace comes from the session, never from the request.** `requireWorkspace()` reads `orgId` from `auth()`: a team if set, else Personal. No route, form or URL ever names a workspace.
- **A chat in another workspace is "not found",** like another user's chat today (invariant 1). Switching team in the sidebar goes to `/`.
- **Shared pool.** One `UsageMonth` row per workspace and month. The charge is the same conditional UPDATE, keyed by workspace, so two teammates pressing at once can never pass 600 together.
- **Scoped plan checks (found in `@clerk/shared`'s `authorization.mjs`).** With a team active, the session token carries the person's plans and features and the team's. A plain `has({ feature: "hd_download" })` matches either, so a Pro user would carry Pro features into a free team. Every check names its scope: `user:pro` and `user:<feature>` in Personal, `org:team` and `org:<feature>` in a team.
- **Plans.** `lib/plans.ts` gains `team` ($49, 600 a month, 4 variations, HD, full history, 5 members) and `free_team` (the team without a plan: 0 generations, 2 variations, last 30 days, never shown as a pricing card). Pricing shows Free, Pro and Team. The Team plan reuses the three Pro feature slugs (Clerk allows one feature on several plans).
- **Free teams can't generate.** Their limit is 0, so the existing charge refuses every press and the studio says "Generating in a team needs the Team plan" with Upgrade (admins) or "Ask a team admin to upgrade" (members). Reason: otherwise every new team is 10 more free generations.
- **Roles.** Clerk's `org:admin` (members, invitations, billing) and `org:member` (everything in the studio). Clerk's own components enforce member and billing management. Our only role check is choosing between Upgrade and "Ask an admin" on pricing and in the studio: `has({ role: "org:admin" })`. Clerk's system permissions aren't in the session token, so we check the role instead.
- **Seats.** The Team plan's seat cap is 5, enforced by Clerk when inviting. The free team gets the same cap, so nobody is dropped when a team buys. Clerk sets a plan's seat cap at creation and can't change it later.
- **Who sent it.** In a team chat each prompt shows the sender's name and avatar, read per request from Clerk's membership list (one call per page, with a timeout; on failure "Teammate"). Names are never copied into our database. A deleted or removed member shows as "Former member".
- **Uploads.** Team photos go to `teams/<orgId>/uploads/<uuid>`, Personal ones stay at `users/<userId>/uploads/<uuid>`. `confirmUpload` checks the prefix of the active workspace. Results stay at `generations/<id>`.
- **Removing a member** takes effect when their session token refreshes, within about 60 s (Clerk's token lifetime). Until then a press could still charge the team. Accepted: it's at most a minute, the charge is still capped by the team's limit, and asking Clerk on every press adds a network call to the hot path.
- **Deleting your account.** Refused while you're the only admin of a team ("Make someone else an admin first"), as well as on Pro and with live jobs (as today). It deletes your Personal workspace (its files and rows), keeps your `User` row as a tombstone so team chats you wrote in stay intact, then deletes your Clerk user (Clerk removes your memberships).
- **Idempotency keys** become unique per workspace instead of per user: a press belongs to the workspace it was made in.

## Context

- Read: `lib/auth.ts`, `lib/entitlements.ts`, `lib/plans.ts`, `lib/data/usage.ts`, `lib/account/delete.ts`, `lib/cloudinary/uploads.ts`, `lib/cloudinary/delete.ts`, `prisma/schema.prisma`, `components/pricing/plan-action.tsx`, `app/(app)/_components/account-menu.tsx`, `scripts/check-billing.ts`; `userId` counts per file (37 files).
- Installed: `@clerk/nextjs` 7.10.10. `CheckoutButton` takes `for: "user" | "organization"`; `has()` claim scopes in `node_modules/@clerk/shared/dist/authorization.mjs`.
- Clerk instance today (Backend API, read only): Organizations are off ("organization_not_enabled_in_instance"); no organization plans.
- Skills: `clerk-orgs` (Membership optional, roles, Next.js patterns, `auth.protect({ role })`), `clerk-billing` B2B patterns (organization plans, seat caps fixed at creation, check `orgId` before `has({ plan })`).
- Builds on plans 05 (data model), 06 (uploads), 12 (billing and credits), 13 (deletion), 15 (rounds).

## Design

- **Principle:** tenancy is a column decided on the server. Every row says which workspace owns it, the workspace comes only from the session, and the database refuses rows that mix workspaces. Second principle, for the migration: data outlives code. We change who owns existing rows by adding the new owner, filling it, switching the code, then dropping the old key.
- **Data** (migration `teams`, one file, applied to the dev database):
  - `enum WorkspaceKind { personal team }`; `model Workspace { id String @id, kind WorkspaceKind, createdAt, deletedAt? }`, with `CHECK ((kind = 'personal' AND id LIKE 'user\_%') OR (kind = 'team' AND id LIKE 'org\_%'))`. Inserted with the first write, like `User`.
  - Expand: add `workspaceId` (nullable) to Chat, Message, Asset, Generation, UsageMonth. Backfill: one Personal workspace per existing `User`, and `workspaceId = userId` on every row.
  - Contract: `workspaceId` NOT NULL, FK to `Workspace` with `ON DELETE CASCADE`. Chat `@@unique([id, workspaceId])` and `@@index([workspaceId, updatedAt desc])`. Message, Asset and Generation point at `Chat(id, workspaceId)` instead of `Chat(id, userId)`, so a row can't sit in another workspace's chat. `UsageMonth` becomes `@@id([workspaceId, month])` and loses `userId`; Generation points at `UsageMonth(workspaceId, usageMonth)`. Idempotency keys become `@@unique([workspaceId, idempotencyKey])` on Message and Generation. `userId` → `User` becomes `ON DELETE RESTRICT` (users are tombstoned, never deleted).
  - `docs/data-model.md` gains a Workspace section and the new deletion order.
- **Flow (Generate in a team):** `requireWorkspace()` → `{ userId, workspaceId: orgId, kind: "team" }` → `getEntitlements()` with `org:` checks → validate the input → [transaction] upsert User and Workspace, insert Message and Generations with `workspaceId` and `userId`, `charge(tx, workspaceId, …)` → commit → [network call] Cloudinary start in `after()` → [transaction] compare-and-set by `(workspaceId, id, status)`; a failure refunds the workspace's `UsageMonth`.
- **Flow (switch team):** Clerk's `OrganizationSwitcher` sets the active organization in the session → full navigation to `/` → every read uses the new workspace.
- **Invariants:**
  - 1 now filters by `workspaceId`; the composite foreign keys make a mixed row impossible.
  - 2 and 3 are unchanged in form, keyed by workspace.
  - 4, 5, 7, 8 and 10 are untouched.
  - 6: deleting an author no longer touches team rows.
  - 9: no new client-supplied ids. The workspace never comes from input.
- **Failure modes:**
  - The migration runs in one transaction (Postgres DDL is transactional). If the backfill fails, nothing changes.
  - The membership-list call fails → names show "Teammate"; nothing else depends on it.
  - A member is removed mid-press → the press is charged to the team (capped by its limit); the next request after the token refresh is Personal.
  - Account deletion fails between steps → as today, pressing Delete again finishes.
- **Trade-offs:** chosen: a `Workspace` table and a `workspaceId` column. Rejected: an `orgId` column that is NULL for Personal. Every query would need "orgId = X, or orgId IS NULL AND userId = Y", and the composite foreign keys can't cover a NULL. Also rejected: copying Clerk memberships into our database. Clerk is the source of truth for who is in a team (one owner per kind of data).

## Cost

- In the app: unchanged. Generate is 1 per variation, from the active workspace's pool. Teams pay $49 to Clerk Billing (test card in development).
- This plan's checks: 0 real generations. Credits, races, ownership and deletion are proved on the database; the Cloudinary image quota is used up this month. When it resets, your test is one Generate in a team: 2 generations.

## Steps

- [x] 1. Clerk setup (needs your OK; you in the Dashboard, or me with `npx clerk` after you log in once):
  - Turn on Organizations with Membership optional, a members limit of 5, and admin delete off.
  - Turn on Billing for organizations.
  - Create the organization plan `team` at $49/month with a seat cap of 5 and the features `four_variations`, `hd_download`, `full_history`.
  - Set the free organization plan's seat cap to 5.
  - Add `NEXT_PUBLIC_CLERK_TEAM_PLAN_ID` to `.env` and `.env.example`.
  - Extend `check:billing` to read organization plans. (Check: `npm run check:billing` is all ✅, including Team's price, seat cap and features.)
- [x] 2. Schema and the `teams` migration (`--create-only`, CHECK and backfill SQL added by hand); `docs/data-model.md`. (Check: `npx prisma migrate status` is clean; a count shows every row has `workspaceId = userId` and one Personal workspace per user.)
- [x] 3. `requireWorkspace()` in `lib/auth.ts`; every `lib/data/` function, action and route takes the workspace for ownership and the user for authorship; `check:auth` accepts `requireWorkspace()` as the first line. (Check: `npm run typecheck`, `npm run check:auth`, existing `npm run check:db` cases pass.)
- [x] 4. Plans and entitlements: `team` and `free_team` in `lib/plans.ts`, scoped `has()` in `lib/entitlements.ts`. (Check: `npm test`, including "a Pro user in a free team gets free_team" and "a Team member gets 600 and HD".)
- [x] 5. Uploads per workspace: `uploadFolder(workspace)`. (Check: `npm run check:uploads`, plus a new case: a team id refused in Personal and the reverse.)
- [x] 6. Studio: the team switcher (Clerk `OrganizationSwitcher`, themed) above the account menu from `xl` and in the header below it; usage pill per workspace ("Team · 12 of 600"); sender name and avatar on team prompts; free team refusal copy. (Check: screenshots at 1440 and 390 px in Personal, a free team and a Team team.)
- [x] 7. Pricing: a third card for Team (signed out → Sign up; Personal → Create a team; team admin → checkout for the organization; member → Ask an admin; on Team → Current plan, Manage). (Check: screenshots; a test-card checkout as an admin moves the team's pill to 600.)
- [x] 8. Deletion: the only-admin refusal, delete the Personal workspace, keep the `User` tombstone. (Check: `npm run check:delete` with a new case: the author's team chat survives, and an only admin is refused.)
- [x] 9. Database proofs. `check:db`: a teammate opens the team chat; an outsider gets 404; a Message in another workspace's chat is refused by the foreign key; a Personal and a team counter are separate. `check:credits`: two teammates racing on one pool never pass the limit; a free team's charge is refused; a team charge leaves the Personal counter alone. (Check: both scripts all ✅.)
- [x] 10. `npm run lint`, `npm run typecheck`, `npm run build`; close-out; proposed `AGENTS.md` lines.

## Files

- **Create:**
  - `prisma/migrations/<ts>_teams/migration.sql`
  - `lib/clerk/members.ts`: names and avatars for a team, with a timeout.
  - `components/studio/team-switcher.tsx`
- **Change:**
  - Schema and docs: `prisma/schema.prisma`, `docs/data-model.md`, `prisma/seed.ts`.
  - Auth and plans: `lib/auth.ts`, `lib/entitlements.ts` (+ test), `lib/plans.ts` (+ test).
  - Data: `lib/data/*.ts` (chats, rounds, edits, usage, renditions, downloads, history, account).
  - Jobs: `lib/jobs/run.ts`, `lib/jobs/transitions.ts`.
  - Cloudinary and deletion: `lib/cloudinary/uploads.ts`, `lib/cloudinary/delete.ts`, `lib/account/delete.ts`.
  - Routes and actions: `app/(app)/(studio)/actions.ts`, the studio pages and layout, both API routes, `app/(app)/_components/site-header.tsx`.
  - Components: `components/studio/{chat-nav,message-bubble,usage-pill,composer}.tsx`, `components/pricing/*`, `components/auth/appearance.ts`.
  - Scripts: `scripts/check-{auth,db,credits,delete,billing,uploads}.*`.
  - `.env.example`.

## Acceptance criteria

- WHEN a user picks a team in the switcher THE APP SHALL show only that team's chats, its usage pill, and new chats saved to the team.
- WHEN a teammate opens a team chat link while the team is active THE APP SHALL show it; WHEN anyone else opens it, or the teammate is in Personal, THE APP SHALL show not found.
- WHEN two teammates generate at the same time THE APP SHALL charge one shared counter and never pass the team's limit.
- WHEN a team has no Team plan THE APP SHALL refuse Generate, Edit, Background, Remove and 16:9 with a message naming the Team plan, and charge nothing.
- WHEN a Pro user switches to a free team THE APP SHALL apply the free team's limits, not Pro's.
- WHEN an admin buys Team THE APP SHALL give the team 600 generations a month, 4 variations, HD and full history.
- WHEN a member who wrote in team chats deletes their account THE APP SHALL keep those chats and show "Former member".
- WHEN the only admin of a team tries to delete their account THE APP SHALL refuse and say why.

## Verification

- The scripts in steps 1 to 9, `npm test`, lint, typecheck and build, all with output.
- Prisma Studio: a team chat's rows all share one `workspaceId` with different `userId`s.
- Clerk: the team, its members and its subscription.
- Pages at 1440 and 390 px.
- Principle proof: the `check:credits` race of two teammates on one pool, and the foreign key refusing a row placed in another workspace's chat.

## Risks and open questions

- **The migration changes the database the Vercel deploy reads** (if it shares `DATABASE_URL`). The deployed code would fail on the new columns until `main` has this code. I'll ask before pushing to `main`.
- **Clerk's free organization plan** is created when organization billing is turned on. If its seat cap can't be set, the instance-wide members limit of 5 still applies.
- **`OrganizationSwitcher` theming** inside a 280 px sidebar is untested. The fallback is the header placement only.
- **No real generation runs in a team until the image quota resets.**

## Course docs (after the build)

The playbook and recording doc get the new order:

| Lesson | Topic |
| --- | --- |
| 9 | Teams (new) |
| 10 | Headline, sizes, download |
| 11 | Billing, now with the Team plan |
| 12 | Profile and deletion, with the only-admin rule and the tombstone |
| 13 | Survive failure |
| 14 | Try to break it, with the removed-member, guessed-chat and Pro-in-a-free-team attacks |
| 15 | Deploy |
| 16 | Auto mode |

The recording doc gains a Teams chapter after Edits, and the later chapters renumber. In the course, Teams comes before Billing, so lesson 9 builds workspaces, the switcher and shared chats with no charges, and lesson 11 adds the Team plan, the shared pool's limit and the free-team refusal.

## Result

Shipped as planned (commit eab9bab plus the close-out commit), with these differences:

- **Seat cap.** Clerk's plan config has no seat field we could set from the CLI, so the 5-member cap is the instance's
  members limit (`max_allowed_memberships: 5`). It applies to every team, free or Team, which is what the plan wanted.
- **Personal ids.** Test scripts' throwaway ids became `user_…` / `org_…`: the new CHECK refuses anything else.
- **Pricing layout.** Three cards didn't fit beside the intro at 1440 px (the heading ran into Free, the Team button
  overflowed), so the intro now sits above the cards at every width.
- **Not-found copy** now says a chat may belong to a team you haven't switched to (no existence leak: same text for all).
- **Phones** get the team switcher under New chat; the header shows it from 640 px.

Verified:

- `check:billing`, `check:credits` (5 new team cases), `check:db` (87, 5 new), `check:delete` (only admin, team chat
  survives), `check:uploads` (team folder) and `check:auth` pass. `npm test` passes (70). Lint, typecheck and build pass.
- In the browser (production build, throwaway Clerk users and team, all deleted afterwards):
  - A free team shows "Free team · 0 left" and the Team plan message.
  - The team chat shows each sender's name.
  - The admin bought Team with Clerk's test card; the pill became "Team · 597 left" and 4 variations unlocked.
  - In Personal: "Free · 8 left", only Personal chats, and the team chat link is not found.
  - The member sees Team as the current plan with no manage button.
  - 390 px has no horizontal scroll.
- 0 real generations.

`check:uploads` also reported that Strict transformations appear to be off on the Cloudinary account. That is unrelated
to this plan and was not changed.

One prompt that would have produced this in one pass: "Add Clerk Organizations (Membership optional) as teams. A new
Workspace table (person or team, from the session, never the request) owns every chat, asset, job and monthly counter.
Migrate existing rows to Personal by expand, backfill, contract. Add a team switcher and shared chats showing who sent
each prompt. Add a Team organization plan ($49, 5 members, 600 shared generations, Pro features) with scoped has()
checks, free teams that can't generate, and account deletion that keeps team chats and refuses a team's only admin.
Prove the shared pool with a race."

## What we learned

Multi-tenancy is one column decided on the server: when every row says which workspace owns it and composite foreign
keys tie children to their chat's workspace, the database refuses cross-team data even if a query is wrong. Changing who
owns existing data is a migration in three moves (expand, backfill, contract). And a session can carry two plans at
once: always say whose plan you mean (`user:` or `org:`), or one person's Pro leaks into a team that never paid.
