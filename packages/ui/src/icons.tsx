const PATHS = {
  account: "M12 4a4 4 0 100 8 4 4 0 000-8zM4 21c1-5 4-6 8-6s7 1 8 6",
  agents: "M6 8h12v11H6zM12 4v4M9.500 12v2M14.500 12v2",
  artifacts: "M6 3h9l4 4v14H6zM9 12h7M9 16h7",
  chair: "M6 3v18M6 12h12v9M6 16h12M6 7h3",
  chart: "M4 4v16h16M8 15l4-5 3 3 5-7",
  chat: "M4 5h16v11H10l-4 4v-4H4z",
  check: "M4 12l5 5L20 6",
  clip: "M20 11.500 12 19.400a5 5 0 01-7-7l8.400-8.400a3.400 3.400 0 014.800 4.800L9.900 17a1.700 1.700 0 01-2.400-2.400l7.600-7.600",
  close: "M6 6l12 12M18 6L6 18",
  compare: "M4 5h7v14H4zM13 5h7v14h-7z",
  down: "M12 4v11M7 11l5 5 5-5M5 20h14",
  fit: "M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5",
  graph: "M4 5h6v5H4zM14 14h6v5h-6zM10 7.500h7V14",
  layers: "M12 3l9 5-9 5-9-5zM3 13l9 5 9-5",
  list: "M4 6h16M4 12h16M4 18h16",
  minus: "M5 12h14",
  more: "M5 12h.01M12 12h.01M19 12h.01",
  move: "M12 3v18M3 12h18M9 6l3-3 3 3M9 18l3 3 3-3M6 9l-3 3 3 3M18 9l3 3-3 3",
  plant: "M12 21v-9M12 12c0-5 3-8 8-8 0 5-3 8-8 8zM12 15c0-4-3-6-7-6 0 4 3 6 7 6z",
  plus: "M12 5v14M5 12h14",
  redo: "M15 7l5 5-5 5M20 12H10a5 5 0 000 10h2",
  skill: "M5 3h11l3 3v15H5zM9 9h6M9 13h6",
  sun: "M12 8a4 4 0 100 8 4 4 0 000-8zM12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.500 1.500M17.500 17.500L19 19M19 5l-1.500 1.500M6.500 17.500L5 19",
  undo: "M9 7l-5 5 5 5M4 12h10a5 5 0 010 10h-2",
  walk: "M3 20h18M6 20V9l6-5 6 5v11M10 20v-6h4v6",
} as const;

export type IconName = keyof typeof PATHS;

export const Icon = ({ name }: { name: IconName }) => <svg className="ic" viewBox="0 0 24 24" aria-hidden="true"><path d={PATHS[name]} /></svg>;
