import type { ElementKind, LayoutElement } from "../types";

const HEIGHT: Record<ElementKind, number> = {
  drive: 0, parking: 1, path: 2, terrace: 3, waste: 3, water: 4, bed: 5, hedge: 6, furniture: 7, shed: 8, gazebo: 8, carport: 8, building: 9, tree: 10,
};

export const sameLayer = (a: LayoutElement, b: LayoutElement) => HEIGHT[a.kind] === HEIGHT[b.kind];
/** Drawing order: ground first, crowns of trees last. */
export const lowFirst = (elements: LayoutElement[]) => elements.toSorted((a, b) => HEIGHT[a.kind] - HEIGHT[b.kind]);
