const PATHS = {
  close: "M6 6l12 12M18 6L6 18",
  compare: "M4 5h7v14H4zM13 5h7v14h-7z",
  down: "M12 4v11M7 11l5 5 5-5M5 20h14",
  fit: "M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5",
  layers: "M12 3l9 5-9 5-9-5zM3 13l9 5 9-5",
  minus: "M5 12h14",
  plant: "M12 21v-9M12 12c0-5 3-8 8-8 0 5-3 8-8 8zM12 15c0-4-3-6-7-6 0 4 3 6 7 6z",
  plus: "M12 5v14M5 12h14",
  redo: "M15 7l5 5-5 5M20 12H10a5 5 0 000 10h2",
  sun: "M12 8a4 4 0 100 8 4 4 0 000-8zM12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.500 1.500M17.500 17.500L19 19M19 5l-1.500 1.500M6.500 17.500L5 19",
  undo: "M9 7l-5 5 5 5M4 12h10a5 5 0 010 10h-2",
  walk: "M3 20h18M6 20V9l6-5 6 5v11M10 20v-6h4v6",
} as const;

export type IconName = keyof typeof PATHS;

export const Icon = ({ name }: { name: IconName }) => <svg className="ic" viewBox="0 0 24 24" aria-hidden="true"><path d={PATHS[name]} /></svg>;
