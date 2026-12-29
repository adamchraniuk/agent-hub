const MINUTE = 60_000;

/** How many guests one visitor may still become in this minute. */
export class NewGuests {
  private start = 0;
  private readonly made = new Map<string, number>();
  constructor(private readonly most: number) {}

  allow(visitor: string, now = Date.now()): boolean {
    if (now - this.start >= MINUTE) {
      this.start = now;
      this.made.clear();
    }
    const count = (this.made.get(visitor) ?? 0) + 1;
    this.made.set(visitor, count);
    return count <= this.most;
  }
}
