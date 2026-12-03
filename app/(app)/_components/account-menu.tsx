"use client";

import { useEffect, useId, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useClerk, useOrganization, useOrganizationList, useUser } from "@clerk/nextjs";
import { Building2, Check, ChevronsUpDown, LogOut, Mail, Plus, Settings, UserRound, Users } from "lucide-react";
import { cx } from "@/lib/cx";
import { focusRing } from "@/components/ui/styles";

/**
 * The one account control (plan 19 rework): who you are and where you are, in one row.
 * The trigger shows your photo and name, and under it the active workspace ("Personal" or
 * the team). Its menu lists your workspaces to switch between, Create team, Manage team
 * (Clerk's team settings: members, invitations, and the Team plan for admins), pending team
 * invitations, then Profile, Manage account and Sign out.
 *
 * Built on Clerk's hooks rather than <UserButton /> plus <OrganizationSwitcher />, so the
 * studio shows one control instead of two. Switching calls Clerk's `setActive()`, then opens
 * `/` and refreshes the server parts: every server read follows the session's active team
 * (`requireWorkspace()`), and the chat on screen belongs to the workspace just left.
 *
 * `sidebar` sits at the bottom of the studio sidebar from 1280 px and opens upwards;
 * `header` is the avatar alone, for narrower screens and pages without the sidebar, and
 * opens downwards. While Clerk loads, a sand placeholder holds the space.
 */
export function AccountMenu({ place }: { place: "sidebar" | "header" }) {
  const sidebar = place === "sidebar";
  const { user, isLoaded } = useUser();
  const { organization } = useOrganization();
  const { userMemberships, userInvitations, setActive } = useOrganizationList({
    userMemberships: { pageSize: 20 },
    userInvitations: { pageSize: 10 },
  });
  const clerk = useClerk();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const menuId = useId();

  // Close on a click outside or on Escape (focus goes back to the trigger).
  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setOpen(false);
      root.current?.querySelector<HTMLButtonElement>("button[aria-haspopup]")?.focus();
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  // Move focus into the menu when it opens, so the keyboard can walk it.
  useEffect(() => {
    if (open) root.current?.querySelector<HTMLElement>('[role="menuitem"], [role="menuitemradio"]')?.focus();
  }, [open]);

  if (!isLoaded || !user) {
    return sidebar ? (
      <span aria-hidden className="flex items-center gap-3 p-2">
        <span className="size-10 rounded-full bg-sand" />
        <span className="h-4 w-28 rounded-full bg-sand" />
      </span>
    ) : (
      <span aria-hidden className="block size-10 rounded-full bg-sand md:size-12" />
    );
  }

  const name = user.fullName?.trim() || user.firstName || user.primaryEmailAddress?.emailAddress.split("@")[0] || "Your account";
  const where = organization?.name ?? "Personal";
  const memberships = userMemberships.data ?? [];
  const invitations = (userInvitations.data ?? []).filter((invitation) => invitation.status === "pending");

  /** Switch the session's workspace, then load `/` fresh (a new chat in that workspace). */
  async function switchTo(organizationId: string | null) {
    if (!setActive || busy) return;
    if ((organization?.id ?? null) === organizationId) return setOpen(false);
    setBusy(true);
    try {
      await setActive({ organization: organizationId });
      // A new chat in that workspace; refresh so the layout (chat list, usage pill) re-reads the session.
      setOpen(false);
      router.push("/");
      router.refresh();
    } catch {
      // Stay where we are; the menu can be tried again.
    } finally {
      setBusy(false);
    }
  }

  async function join(invitation: (typeof invitations)[number]) {
    if (busy) return;
    setBusy(true);
    try {
      await invitation.accept();
      await switchTo(invitation.publicOrganizationData.id);
    } catch {
      setBusy(false);
    }
  }

  const item = cx(
    "flex w-full items-center gap-3 rounded-control px-3 py-2 text-left text-sm text-ink hover:bg-sand disabled:opacity-50",
    focusRing,
  );
  const sectionLabel = "px-3 pb-1 pt-2 font-display text-xs font-medium uppercase tracking-label text-ink-muted";
  const icon = "size-4 shrink-0";

  /** Arrow keys move between items (a menu's expected keyboard), Home and End jump. */
  function onMenuKey(event: React.KeyboardEvent<HTMLDivElement>) {
    const items = [...event.currentTarget.querySelectorAll<HTMLElement>('[role="menuitem"], [role="menuitemradio"]')];
    const at = items.indexOf(document.activeElement as HTMLElement);
    const go = (index: number) => items[(index + items.length) % items.length]?.focus();
    if (event.key === "ArrowDown") go(at + 1);
    else if (event.key === "ArrowUp") go(at - 1);
    else if (event.key === "Home") go(0);
    else if (event.key === "End") go(items.length - 1);
    else return;
    event.preventDefault();
  }

  return (
    <div ref={root} className={cx("relative", sidebar && "w-full")}>
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        aria-label={sidebar ? undefined : `Account menu: ${name}, ${where}`}
        onClick={() => setOpen((value) => !value)}
        className={cx(
          sidebar
            ? "flex w-full items-center gap-3 rounded-control p-2 text-left hover:bg-sand"
            : "block rounded-full ring-teal ring-offset-2 ring-offset-cream hover:ring-2",
          focusRing,
        )}
      >
        <span className={cx("relative shrink-0 overflow-hidden rounded-full border border-line", sidebar ? "size-10" : "size-10 md:size-12")}>
          <Image src={user.imageUrl} alt="" fill sizes="48px" className="object-cover" />
        </span>
        {sidebar && (
          <>
            <span className="min-w-0 flex-1">
              <span className="block truncate font-display text-sm font-medium uppercase tracking-label text-ink">{name}</span>
              <span className="mt-0.5 flex items-center gap-1.5 truncate text-xs text-ink-muted">
                {organization ? <Users aria-hidden className="size-3.5 shrink-0" strokeWidth={2} /> : null}
                <span className="truncate">{where}</span>
              </span>
            </span>
            <ChevronsUpDown aria-hidden className="size-4 shrink-0 text-ink-muted" strokeWidth={2} />
          </>
        )}
      </button>

      {open && (
        <div
          id={menuId}
          role="menu"
          aria-label="Account and workspaces"
          onKeyDown={onMenuKey}
          className={cx(
            "absolute z-50 rounded-panel border border-line bg-cream p-2",
            sidebar ? "inset-x-0 bottom-full mb-2" : "right-0 top-full mt-2 w-72",
          )}
        >
          <div className="flex items-center gap-3 border-b border-line-soft px-3 pb-3 pt-1">
            <span className="relative size-9 shrink-0 overflow-hidden rounded-full border border-line">
              <Image src={user.imageUrl} alt="" fill sizes="36px" className="object-cover" />
            </span>
            <span className="min-w-0">
              <span className="block truncate text-sm font-medium text-ink">{name}</span>
              <span className="block truncate text-xs text-ink-muted">{user.primaryEmailAddress?.emailAddress}</span>
            </span>
          </div>

          <p className={cx(sectionLabel, "mt-1")} id={`${menuId}-workspaces`}>
            Workspace
          </p>
          <div role="group" aria-labelledby={`${menuId}-workspaces`}>
            <button type="button" role="menuitemradio" aria-checked={!organization} disabled={busy} className={item} onClick={() => switchTo(null)}>
              <UserRound aria-hidden className={icon} strokeWidth={1.75} />
              <span className="flex-1 truncate">Personal</span>
              {!organization && <Check aria-hidden className={icon} strokeWidth={2} />}
            </button>
            {memberships.map(({ organization: team }) => {
              const active = organization?.id === team.id;
              return (
                <button
                  key={team.id}
                  type="button"
                  role="menuitemradio"
                  aria-checked={active}
                  disabled={busy}
                  className={item}
                  onClick={() => switchTo(team.id)}
                >
                  <span className="relative size-4 shrink-0 overflow-hidden rounded-check">
                    {team.hasImage ? (
                      <Image src={team.imageUrl} alt="" fill sizes="16px" className="object-cover" />
                    ) : (
                      <Building2 aria-hidden className={icon} strokeWidth={1.75} />
                    )}
                  </span>
                  <span className="flex-1 truncate">{team.name}</span>
                  {active && <Check aria-hidden className={icon} strokeWidth={2} />}
                </button>
              );
            })}
            {invitations.map((invitation) => (
              <button key={invitation.id} type="button" role="menuitem" disabled={busy} className={item} onClick={() => join(invitation)}>
                <Mail aria-hidden className={icon} strokeWidth={1.75} />
                <span className="flex-1 truncate">Join {invitation.publicOrganizationData.name}</span>
              </button>
            ))}
            {organization && (
              <button
                type="button"
                role="menuitem"
                className={item}
                onClick={() => {
                  setOpen(false);
                  clerk.openOrganizationProfile();
                }}
              >
                <Users aria-hidden className={icon} strokeWidth={1.75} />
                Manage team
              </button>
            )}
            <button
              type="button"
              role="menuitem"
              className={item}
              onClick={() => {
                setOpen(false);
                clerk.openCreateOrganization({ afterCreateOrganizationUrl: "/" });
              }}
            >
              <Plus aria-hidden className={icon} strokeWidth={1.75} />
              Create team
            </button>
          </div>

          <div className="mt-2 border-t border-line-soft pt-2">
            <Link href="/profile" role="menuitem" className={item} onClick={() => setOpen(false)}>
              <UserRound aria-hidden className={icon} strokeWidth={1.75} />
              Profile
            </Link>
            <button
              type="button"
              role="menuitem"
              className={item}
              onClick={() => {
                setOpen(false);
                clerk.openUserProfile();
              }}
            >
              <Settings aria-hidden className={icon} strokeWidth={1.75} />
              Manage account
            </button>
            <button type="button" role="menuitem" className={item} onClick={() => clerk.signOut({ redirectUrl: "/sign-in" })}>
              <LogOut aria-hidden className={icon} strokeWidth={1.75} />
              Sign out
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
