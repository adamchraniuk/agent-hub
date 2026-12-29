const RESET = "inset:auto;margin:0;border:0;padding:0;background:none;overflow:visible;width:auto;height:auto";

/** Closed, so that a script on the page cannot read the translation or reach the buttons. */
export function createOverlay(position: "absolute" | "fixed"): { host: HTMLElement; root: ShadowRoot } {
  const host = document.createElement("div");
  host.popover = "manual";
  host.style.cssText = `position:${position};${RESET}`;
  return { host, root: host.attachShadow({ mode: "closed" }) };
}

/** An open modal dialog makes everything outside it inert, so the overlay has to live inside that dialog. */
export function showOverlay(host: HTMLElement, near: Node | null | undefined): void {
  const element = near instanceof Element ? near : near?.parentElement;
  (element?.closest("dialog:modal") ?? document.documentElement).append(host);
  host.showPopover();
}

export function clamp(value: number, size: number, available: number): number {
  return Math.max(8, Math.min(value, available - size - 8));
}

/** Below the anchor, above it when there is no room, and always inside the viewport. */
export function topFor(anchor: { top: number; bottom: number }, height: number, viewport: number): number {
  const below = anchor.bottom + 8;
  const above = anchor.top - height - 8;
  if (below + height + 8 > viewport && above >= 8) return above;
  return clamp(below, height, viewport);
}
