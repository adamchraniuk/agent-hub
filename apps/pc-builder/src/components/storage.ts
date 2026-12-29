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

const WORK = "pc-builder-v1";
const TRACES = "pc-builder-traces-v1";
const PRICES = "pc-builder-prices-v1";

export const tab = {
  work: <T,>(empty: T) => read(sessionStorage, WORK, empty),
  saveWork: (value: unknown) => write(sessionStorage, WORK, value),
  traces: <T,>(empty: T) => read(sessionStorage, TRACES, empty),
  saveTraces: (value: unknown) => write(sessionStorage, TRACES, value),
  clear: () => [WORK, TRACES].forEach((key) => sessionStorage.removeItem(key)),
};

export interface MyPrice {
  price: number;
  /** The day on which the user typed it. */
  on: string;
}
export const browser = {
  prices: () => read<Record<string, MyPrice>>(localStorage, PRICES, {}),
  savePrices: (value: Record<string, MyPrice>) => write(localStorage, PRICES, value),
};
