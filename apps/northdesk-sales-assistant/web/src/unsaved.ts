import { say } from "language";
import { holdUnsaved } from "ui/browser";
import { onScopeDispose, watch } from "vue";

/** For typed text that the page keeps in another section. What takes the text off the screen for good asks `mayLeave` first. */
export function useUnsaved(typed: () => boolean): { mayLeave: () => boolean } {
  let release: (() => void) | undefined;
  watch(typed, (now) => {
    release?.();
    release = now ? holdUnsaved(true) : undefined;
  }, { immediate: true });
  onScopeDispose(() => release?.());
  return { mayLeave: () => !typed() || confirm(say("Masz niezapisane zmiany. Porzucić je?", "You have changes that are not saved. Drop them?")) };
}
