import { useEffect, useMemo, useState } from "react";
import { dist, type Point } from "@/lib/geo/polygon";
import type { CheckResult } from "@/lib/rules/check";
import { atDistance, movedTo, nearestPlace, stoppedBy, wayToBoundary } from "@/lib/rules/place";
import type { SkillRules } from "@/lib/rules/skillRules";
import type { Edge, Layout, LayoutElement, ParcelCard } from "@/lib/types";
import type { useVariant } from "./useVariant";

const REST_MS = 250;
const SLICE_MS = 10;

interface Props {
  card: ParcelCard;
  skill: SkillRules | null;
  variants: ReturnType<typeof useVariant>;
  check: CheckResult | undefined;
  checkOf: ((layout: Layout) => CheckResult) | null;
}

/** Another place for one element, seen with its rules and not saved until the person says so. */
export function useTrial({ card, skill, variants, check, checkOf }: Props) {
  /** `edge` is the boundary that the slider measures from. It stays the same while the slider moves. */
  const [tried, setTried] = useState<{ id: string; at: Point; edge: Edge | null } | null>(null);
  const [done, setDone] = useState<{ id: string; was: LayoutElement; step: unknown } | null>(null);
  const layout = variants.variant?.layout;
  const now = layout?.elements.find((e) => e.id === (tried ?? done)?.id);
  const on = tried && now && check && checkOf && skill && layout && !variants.locked ? { ...tried, now, check, checkOf, skill, layout } : null;
  const kept = done && now && !variants.locked && variants.lastStep() === done.step ? done : null;

  const [x, y] = on?.at ?? [0, 0];
  const id = on?.id;
  const elements = useMemo(() => (id && layout ? movedTo(layout.elements, id, [x, y]) : null), [id, layout, x, y]);
  const result = useMemo(() => (elements && layout && checkOf ? checkOf({ ...layout, elements }) : null), [elements, layout, checkOf]);
  const stopped = useMemo(() => (id && check && result && elements && skill ? stoppedBy(check, result, elements, id, skill) : []), [id, check, result, elements, skill]);

  const [nearest, setNearest] = useState<{ of: LayoutElement[]; place: Point | null } | null>(null);
  const broken = stopped.length > 0;
  useEffect(() => {
    if (!broken || !elements || !id || !layout || !checkOf || !skill) return;
    const search = nearestPlace({ card, skill, elements: layout.elements, id, from: [x, y], checkOf: (list) => checkOf({ ...layout, elements: list }) });
    const go = () => {
      const end = performance.now() + SLICE_MS;
      while (performance.now() < end) {
        const next = search.next();
        if (next.done) return setNearest({ of: elements, place: next.value });
      }
      timer = setTimeout(go);
    };
    let timer = setTimeout(go, REST_MS);
    return () => clearTimeout(timer);
  }, [broken, elements]);

  const begin = (e: LayoutElement) => { setDone(null); setTried({ id: e.id, at: [e.x, e.y], edge: wayToBoundary(card, e)?.edge ?? null }); };
  const to = (at: Point) => setTried((t) => t && now ? { ...t, at, edge: wayToBoundary(card, { ...now, x: at[0], y: at[1] })?.edge ?? null } : t);
  const element = elements?.find((e) => e.id === id);
  return {
    on: on && element && result ? { id: on.id, was: on.now, element, edge: on.edge, elements: elements!, check: result, stopped, moved: dist([on.now.x, on.now.y], on.at) > 0.004, nearest: nearest && nearest.of === elements ? nearest.place : undefined } : null,
    done: kept && now && { was: kept.was, element: now },
    begin,
    to,
    slide: (distance: number) => setTried((t) => (t?.edge && now ? { ...t, at: atDistance(t.edge, { ...now, x: t.at[0], y: t.at[1] }, distance) } : t)),
    end: () => { setTried(null); setDone(null); },
    accept: () => {
      if (!on) return;
      variants.move(on.id, { x: on.at[0], y: on.at[1] });
      setDone({ id: on.id, was: on.now, step: variants.lastStep() });
      setTried(null);
    },
    takeBack: () => {
      if (!kept) return;
      variants.undo();
      begin(kept.was);
    },
  };
}
