export interface Box { minX: number; minY: number; maxX: number; maxY: number }
/** A place at the edge of the picture, and the direction out of it in degrees, counter-clockwise from the right. */
export interface Edge { x: number; y: number; angle: number }

/** Beyond this the plot itself would get too small. */
const MOST = 1.5;

/** The view with every box that is near enough, and `around` metres beside it. */
export function widened(view: Box, boxes: Box[], around: number): Box {
  return boxes.reduce((now, b) => {
    const next = { minX: Math.min(now.minX, b.minX - around), minY: Math.min(now.minY, b.minY - around), maxX: Math.max(now.maxX, b.maxX + around), maxY: Math.max(now.maxY, b.maxY + around) };
    const fits = next.maxX - next.minX <= MOST * (view.maxX - view.minX) && next.maxY - next.minY <= MOST * (view.maxY - view.minY);
    return fits ? next : now;
  }, view);
}

/** Where to point at a box that the view does not show. Null when a part of it is seen. */
export function toEdge(view: Box, box: Box, inset: number): Edge | null {
  if (box.minX < view.maxX && box.maxX > view.minX && box.minY < view.maxY && box.maxY > view.minY) return null;
  const [cx, cy] = [(view.minX + view.maxX) / 2, (view.minY + view.maxY) / 2];
  const [dx, dy] = [(box.minX + box.maxX) / 2 - cx, (box.minY + box.maxY) / 2 - cy];
  const t = Math.min(((view.maxX - view.minX) / 2 - inset) / Math.abs(dx), ((view.maxY - view.minY) / 2 - inset) / Math.abs(dy));
  return { x: cx + dx * t, y: cy + dy * t, angle: (Math.atan2(dy, dx) * 180) / Math.PI };
}
