const SLOW_MS = 30;
const FRAMES = 9;
const LEAST = 0.4;

/** How sharp the 3D view is while it moves, as a part of its full sharpness. A picture that stands still is always full. */
export class Sharpness {
  part = 1;
  private times: number[] = [];

  moved(ms: number) {
    this.times.push(ms);
    if (this.times.length < FRAMES) return;
    const middle = this.times.toSorted((a, b) => a - b)[FRAMES >> 1]!;
    this.times = [];
    if (middle > SLOW_MS) this.part = Math.max(LEAST, this.part * 0.75);
  }
}
