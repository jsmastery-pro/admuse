"use client";

import { useEffect } from "react";
import { useClerk } from "@clerk/nextjs";

/**
 * Remember me (plan 04). Clerk has one session lifetime per instance, so "don't
 * remember me" is done here: on sign-in we leave a browser-session cookie (no
 * expiry, so the browser drops it on close) and a flag in localStorage. When a
 * signed-in page loads with the flag but without the cookie, the browser was
 * closed: sign out.
 *
 * A convenience, not a security control: the Clerk session stays valid until this
 * runs, and browsers that restore sessions on restart keep the cookie.
 */
const FLAG = "admuse:forget-on-close";
const COOKIE = "admuse_session";

/** Call right before signing in (password or Google), with the checkbox's value. */
export function rememberSession(remember: boolean) {
  if (remember) {
    localStorage.removeItem(FLAG);
    return;
  }
  localStorage.setItem(FLAG, "1");
  const secure = location.protocol === "https:" ? "; Secure" : "";
  document.cookie = `${COOKIE}=1; Path=/; SameSite=Lax${secure}`;
}

/** Mounted in the signed-in layout. Renders nothing. */
export function ForgetOnClose() {
  const { loaded, signOut } = useClerk();

  useEffect(() => {
    if (!loaded || localStorage.getItem(FLAG) !== "1") return;
    const browserSessionAlive = document.cookie.split("; ").includes(`${COOKIE}=1`);
    if (browserSessionAlive) return;
    localStorage.removeItem(FLAG);
    void signOut({ redirectUrl: "/sign-in" });
  }, [loaded, signOut]);

  return null;
}
