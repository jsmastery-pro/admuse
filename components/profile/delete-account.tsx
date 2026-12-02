"use client";

import { useState, useTransition } from "react";
import { useClerk } from "@clerk/nextjs";
import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { deleteAccount } from "@/app/(app)/profile/actions";

/**
 * Delete account (plan 13): type DELETE, then press the red button. No browser dialog.
 * On success Clerk's user is gone; sign the browser out and leave for sign-up.
 */
export function DeleteAccountForm({ resuming }: { resuming: boolean }) {
  const { signOut } = useClerk();
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const ready = confirm === "DELETE";

  function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!ready) return;
    setError(null);
    start(async () => {
      try {
        const result = await deleteAccount({ confirm: "DELETE" });
        if ("error" in result) return setError(result.error);
        await signOut({ redirectUrl: "/sign-up" });
      } catch (caught) {
        console.error("[delete account]", caught);
        setError("Couldn't reach AdMuse. Press Delete again.");
      }
    });
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      {resuming && (
        <p role="status" className="text-md font-medium text-danger">
          Deletion is in progress. Press Delete account to finish.
        </p>
      )}
      <p aria-hidden className="text-md">
        Type <strong className="font-display tracking-label">DELETE</strong> to confirm
      </p>
      <Input
        label="Type DELETE to confirm"
        size="lg"
        value={confirm}
        onChange={(event) => setConfirm(event.target.value)}
        autoComplete="off"
        spellCheck={false}
        className="max-w-72"
      />
      <p className="text-sm text-ink-muted">
        This removes every chat, ad and photo, then your sign-in. It can&apos;t be undone.
      </p>
      <div>
        <Button type="submit" variant="danger" size="lg" icon={Trash2} disabled={!ready} pending={pending} pendingText="Deleting…">
          Delete account
        </Button>
      </div>
      {error && (
        <p role="alert" className="text-md text-danger">
          {error}
        </p>
      )}
    </form>
  );
}
