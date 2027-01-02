import { dist, type Point, pointToSegment, type Ring } from "./polygon";

function between(points: Point[], metres: number): Point[] {
  const [a, b] = [points[0]!, points.at(-1)!];
  let [far, at] = [metres, 0];
  for (let i = 1; i < points.length - 1; i++) {
    const d = pointToSegment(points[i]!, [a, b]);
    if (d > far) [far, at] = [d, i];
  }
  return at ? [...between(points.slice(0, at + 1), metres).slice(0, -1), ...between(points.slice(at), metres)] : [a, b];
}

/** The same ring without the corners that move its sides by less than `metres`. */
export function simplified(ring: Ring, metres: number): Ring {
  if (ring.length <= 4) return ring;
  const far = ring.reduce((best, p, i) => (dist(p, ring[0]!) > dist(ring[best]!, ring[0]!) ? i : best), 0);
  const made = [...between(ring.slice(0, far + 1), metres).slice(0, -1), ...between([...ring.slice(far), ring[0]!], metres).slice(0, -1)];
  return made.length < 3 ? ring : made;
}
