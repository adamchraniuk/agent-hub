import { type RefObject, useEffect, useState } from "react";

/** Width of the editor itself: in the hub it stands beside a chat, so the width of the screen says nothing. */
export function useWidth(box: RefObject<HTMLElement | null>, ready: boolean): number {
  const [width, setWidth] = useState(1440);
  useEffect(() => {
    if (!box.current) return;
    const seen = new ResizeObserver(([entry]) => setWidth(entry!.contentRect.width));
    seen.observe(box.current);
    return () => seen.disconnect();
  }, [box, ready]);
  return width;
}
