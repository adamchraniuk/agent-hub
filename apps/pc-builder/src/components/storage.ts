/** Agreed: nothing the user writes is stored on the server. The tab keeps the work until it is closed, and only prices stay longer. */
const read = <T,>(store: Storage, key: string, empty: T): T => {
  try {
    return { ...empty, ...(JSON.parse(store.getItem(key) ?? "{}") as Partial<T>) };
  } catch {
    store.removeItem(key);
    return empty;
  }
};
const write = (store: Storage, key: string, value: unknown) => store.setItem(key, JSON.stringify(value));

let account = "";
/** Two people may use one browser. What was saved before the accounts goes to the first one who comes. */
export function openStorage(id: string) {
  account = id;
  for (const [store, key] of [[sessionStorage, WORK], [sessionStorage, TRACES], [localStorage, PRICES]] as const) {
    const old = store.getItem(key);
    if (old !== null && store.getItem(mine(key)) === null) store.setItem(mine(key), old);
    store.removeItem(key);
  }
}
const mine = (key: string) => `${key}:${account}`;

const WORK = "pc-builder-v1";
const TRACES = "pc-builder-traces-v1";
const PRICES = "pc-builder-prices-v1";

export const tab = {
  work: <T,>(empty: T) => read(sessionStorage, mine(WORK), empty),
  saveWork: (value: unknown) => write(sessionStorage, mine(WORK), value),
  traces: <T,>(empty: T) => read(sessionStorage, mine(TRACES), empty),
  saveTraces: (value: unknown) => write(sessionStorage, mine(TRACES), value),
  clear: () => [WORK, TRACES].forEach((key) => sessionStorage.removeItem(mine(key))),
};

export interface MyPrice {
  price: number;
  /** The day on which the user typed it. */
  on: string;
}
export const browser = {
  prices: () => read<Record<string, MyPrice>>(localStorage, mine(PRICES), {}),
  savePrices: (value: Record<string, MyPrice>) => write(localStorage, mine(PRICES), value),
};
