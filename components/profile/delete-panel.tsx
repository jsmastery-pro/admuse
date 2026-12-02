import { requireUserId } from "@/lib/auth";
import { isTombstoned } from "@/lib/data/account";
import { DeleteAccountForm } from "./delete-account";
import { statHeading } from "./panel";

/** The Delete account panel under Clerk's settings (plan 13). */
export async function DeletePanel() {
  const userId = await requireUserId();
  const resuming = await isTombstoned(userId);
  return (
    <section aria-labelledby="delete-title" className="flex flex-col gap-4 rounded-panel border border-danger px-5 py-6 md:px-8">
      <h2 id="delete-title" className={statHeading}>
        Delete account
      </h2>
      <DeleteAccountForm resuming={resuming} />
    </section>
  );
}
