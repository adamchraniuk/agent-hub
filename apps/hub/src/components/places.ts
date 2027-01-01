/** Where the window of an artifact is. On a phone it is always `full`. */
export const PLACES = ["full", "float", "left", "right"] as const;
export type Place = (typeof PLACES)[number];

/** The menu and the page. The window is outside it, so that it can cover it or stand beside it. */
export const SHELL = "shell";
/** The field for a message. */
export const FIELD = "message";
/** Whether the person folded the list on the left. */
export const LIST_COOKIE = "agent-hub.list";
