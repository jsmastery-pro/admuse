# Plans

One line per plan. The agent adds a line when it writes a plan and updates the status at close-out.

- [01 · Design system](01-design-system.md) — tokens, `components/ui/` and a dev-only `/design-system` page · done
- [02 · Studio](02-studio.md) — sidebar, conversation, ad states, preview, resize, download and the empty state, on sample data behind `lib/data/` · done
- [03 · Auth](03-auth.md) — Clerk sign-in and sign-up from the designs, proxy gate with an allow-list, real `requireUserId()`, account menu, `check:auth` script · done
- [04 · Auth forms, exact](04-auth-exact-forms.md) — custom sign-in and sign-up on Clerk hooks to match the designs: Full name, Confirm password, Remember me, Terms, field icons, new logo mark and bell · done
- [05 · Database](05-database.md) — Postgres via Prisma 7: the data model in one `init` migration (CHECKs in SQL), an idempotent seed of the sample chats for `SEED_USER_ID`, and `lib/data/` reading Prisma scoped by `userId` · done
- [06 · Uploads](06-uploads.md) — signed direct-to-Cloudinary uploads to `users/<id>/uploads/`, Admin API confirm before the chat is saved, signed URLs only, `check:uploads` · done
- [07 · Generate ads](07-generate-ads.md) — 2 real ads per Generate with Cloudinary `image_to_image` (auto model, `economy_fast`), jobs in `after()` with compare-and-set status, results renamed to `authenticated` at `generations/<id>`, a per-message status route polled every 2 s; cost 0 until lesson 10 · done
- [08 · Ad direction](08-ad-direction.md) — a fixed ad-direction frame around the user's words, one creative direction per variation (headline space top or left), and the exact prompt plus direction key saved on each `Generation` before it is sent · done
- [09 · Edit, Background, Remove and versions](09-edit-versions.md) — Edit on `image_to_image`, Background and Remove on Cloudinary's generative effects stored as new private assets, every result a child `Asset` of the version it came from, a Versions strip and a saved selection; cost 0 until lesson 10 · done
- [10 · Headline, resize and download](10-headline-resize-download.md) — headline as a signed text overlay (ink on a cream label, placed by the ad's direction), 4:5 and 1:1 smart crops, 16:9 as a generative fill job stored once per version and reused, downloads through a route that names the file `<title>-ad-n-vk-<format>.jpg`; cost 0 until lesson 10 · done
- [11 · Pricing](11-pricing.md) — public `/pricing` from the design: Free and Pro cards fed by `lib/plans.ts` (the one plan catalogue, also read by the usage pill), honest buttons until Clerk Billing, phone layout · done
- [12 · Billing and credits](12-billing-credits.md) — Clerk Billing (Pro $19, checkout drawer), `lib/entitlements.ts` from `has()`, the conditional charge in every paid transaction with refunds on failure, `check:credits` races and `check:billing`, plan and generations left in the studio · done
- [13 · Profile](13-profile.md) — `/profile` from the design (Clerk identity, plan and billing date, usage, account), Plan & Billing with monthly history, Account Settings on Clerk's UserProfile, Profile in the account menu instead of the navbar, Delete account as tombstone → purge files → delete rows → delete Clerk user · approved
- [14 · Product insight](14-product-insight.md) — Cloudinary AI Vision reads the uploaded photo once (cached in its context), shows what it sees and three idea pills, and fills `-v3` ad directions with the product, colours, materials and fitting scenes; falls back to `-v2` · approved
