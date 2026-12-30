import type { LookStudio } from "./lookStudio";

let shared: { studio: Promise<LookStudio>; users: number } | null = null;

/** The one studio of the page. It closes when nobody uses it any more. */
export function borrowStudio(): { studio: Promise<LookStudio>; giveBack: () => void } {
  const mine = (shared ??= { studio: import("./lookStudio").then((m) => new m.LookStudio()), users: 0 });
  mine.users++;
  const giveBack = () => {
    if (--mine.users) return;
    if (shared === mine) shared = null;
    mine.studio.then((s) => s.dispose(), () => {});
  };
  return { studio: mine.studio, giveBack };
}
