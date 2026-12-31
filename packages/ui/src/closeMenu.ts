/** A `details` with the class `menu` closes after a click outside, Escape or a choice; with `stays` not after a choice. Returns the way to stop. */
export function closeMenu(box: HTMLDetailsElement, stays = false): () => void {
  const outside = (event: Event) => { if (box.open && !box.contains(event.target as Node)) box.open = false; };
  const escape = (event: KeyboardEvent) => {
    if (event.key !== "Escape" || !box.open) return;
    event.stopPropagation();
    box.open = false;
    box.querySelector("summary")?.focus();
  };
  const choice = (event: Event) => { if (!stays && (event.target as Element).closest("button")) box.open = false; };
  document.addEventListener("pointerdown", outside);
  document.addEventListener("focusin", outside);
  box.addEventListener("keydown", escape);
  box.addEventListener("click", choice);
  return () => {
    document.removeEventListener("pointerdown", outside);
    document.removeEventListener("focusin", outside);
    box.removeEventListener("keydown", escape);
    box.removeEventListener("click", choice);
  };
}
