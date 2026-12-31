import { holdUnsaved } from "ui/browser";
import { onScopeDispose, watch } from "vue";

/** For typed text. `kept` when the page itself keeps the text in another view. */
export function useUnsaved(typed: () => boolean, kept = false): void {
  let release: (() => void) | undefined;
  watch(typed, (now) => {
    release?.();
    release = now ? holdUnsaved(kept) : undefined;
  }, { immediate: true });
  onScopeDispose(() => release?.());
}
