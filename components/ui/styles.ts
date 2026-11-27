/** Shared state styles, so every control focuses and disables the same way. */

/**
 * Teal outline for keyboard focus only (not on mouse click).
 * Tailwind v4 gotcha: `outline-none` sets the outline *style* variable to none,
 * and `outline-2` reuses it, so `outline-solid` must be stated or no ring shows.
 */
export const focusRing =
  "outline-none focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal";

/** Same ring for a styled span whose hidden input (the `peer`) has focus. */
export const peerFocusRing =
  "peer-focus-visible:outline-solid peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-teal";

/** Dimmed and inert-looking. Pair hover styles with `not-disabled:` so they don't fire. */
export const disabledLook = "disabled:cursor-not-allowed disabled:opacity-50";

/**
 * A thin scrollbar for scrolling panels (the conversation, the chat list): a soft line on a
 * clear track, teal while the pointer is over the panel. Tailwind 4.3's own `scrollbar-*`
 * utilities, so it follows the color tokens. Safari keeps its native overlay scrollbar.
 */
export const thinScrollbar = "scrollbar-thin scrollbar-thumb-line-soft hover:scrollbar-thumb-teal";
