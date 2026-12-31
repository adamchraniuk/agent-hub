export type TrailKind = "order" | "invoice";
export interface TrailStart { kind: TrailKind; id: string }

const SHAPES: Record<TrailKind, RegExp> = { order: /^OR-[A-Z2-7]{6}$/, invoice: /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/ };
export const canStart = ({ kind, id }: TrailStart) => SHAPES[kind].test(id);
export const trailAddress = ({ kind, id }: TrailStart) => `/trails/${kind}/${encodeURIComponent(id)}`;
