import { useEffect, useRef } from "react";

interface Shortcuts {
  /** False when there was nothing to end. */
  onEscape: () => boolean;
  onUndo: () => void;
  onRedo: () => void;
  onRemove: () => boolean;
  onDuplicate: () => boolean;
  onCopy: () => boolean;
  onPaste: () => boolean;
}

/** Keys that work wherever the focus is, except in a field and in a dialog. */
export function useShortcuts(shortcuts: Shortcuts) {
  const latest = useRef(shortcuts);
  latest.current = shortcuts;
  useEffect(() => {
    const listen = (e: KeyboardEvent) => {
      if (e.defaultPrevented || document.querySelector("dialog[open]")) return;
      const typing = e.target instanceof HTMLElement && e.target.closest("input, textarea, select");
      const { onEscape, onUndo, onRedo, onRemove, onDuplicate, onCopy, onPaste } = latest.current;
      if (e.key === "Escape") return void (onEscape() && e.preventDefault());
      if (typing) return;
      const key = e.key.toLowerCase();
      if ((e.metaKey || e.ctrlKey) && !e.altKey && (key === "z" || key === "y")) {
        e.preventDefault();
        if (key === "y" || e.shiftKey) onRedo();
        else onUndo();
      } else if ((e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && (key === "d" || key === "v" || (key === "c" && !getSelection()?.toString()))) {
        if (!e.repeat && (key === "d" ? onDuplicate : key === "c" ? onCopy : onPaste)()) e.preventDefault();
      } else if ((e.key === "Backspace" || e.key === "Delete") && onRemove()) e.preventDefault();
    };
    window.addEventListener("keydown", listen);
    return () => window.removeEventListener("keydown", listen);
  }, []);
}
