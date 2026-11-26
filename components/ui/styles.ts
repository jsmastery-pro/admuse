/** Shared state styles, so every control focuses and disables the same way. */

/** Teal outline for keyboard focus only (not on mouse click). */
export const focusRing =
  "outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal";

/** Same ring for a styled span whose hidden input (the `peer`) has focus. */
export const peerFocusRing =
  "peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-teal";

/** Dimmed and inert-looking. Pair hover styles with `not-disabled:` so they don't fire. */
export const disabledLook = "disabled:cursor-not-allowed disabled:opacity-50";
