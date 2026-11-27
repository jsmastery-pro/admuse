# Plans

One line per plan. The agent adds a line when it writes a plan and updates the status at close-out.

- [01 · Design system](01-design-system.md) — tokens, `components/ui/` and a dev-only `/design-system` page · done
- [02 · Studio](02-studio.md) — sidebar, conversation, ad states, preview, resize, download and the empty state, on sample data behind `lib/data/` · done
- [03 · Auth](03-auth.md) — Clerk sign-in and sign-up from the designs, proxy gate with an allow-list, real `requireUserId()`, account menu, `check:auth` script · done
- [04 · Auth forms, exact](04-auth-exact-forms.md) — custom sign-in and sign-up on Clerk hooks to match the designs: Full name, Confirm password, Remember me, Terms, field icons, new logo mark and bell · done
- [05 · Database](05-database.md) — Postgres via Prisma 7: the data model in one `init` migration (CHECKs in SQL), an idempotent seed of the sample chats for `SEED_USER_ID`, and `lib/data/` reading Prisma scoped by `userId` · done
- [06 · Uploads](06-uploads.md) — signed direct-to-Cloudinary uploads to `users/<id>/uploads/`, Admin API confirm before the chat is saved, signed URLs only, `check:uploads` · approved
