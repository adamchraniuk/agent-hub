import { type Language, say } from "language";
import type { ReadNeeds } from "@/lib/agent/needs";
import type { AppState, Proposals, Traced } from "@/lib/server/service";
import type { Build, Fixed, MyPrices, Needs } from "@/lib/types";

async function read<T>(response: Response): Promise<T> {
  const data = (await response.json().catch(() => ({}))) as T & { error?: string };
  if (!response.ok) throw new Error(data.error ?? say(`Błąd serwera (${response.status}).`, `Server error (${response.status}).`));
  return data;
}
const post = <T,>(path: string, body: unknown) => fetch(`/api/${path}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).then((r) => read<T>(r));

export const api = {
  state: () => fetch("/api/state").then((r) => read<AppState>(r)),
  needs: (text: string) => post<Traced<ReadNeeds>>("needs", { text }),
  builds: (needs: Needs, fixed: Fixed, prices: MyPrices, language?: Language) => post<Proposals>("builds", { needs, fixed, prices, language }),
  revise: (needs: Needs, fixed: Fixed, prices: MyPrices, current: Build, name: string, request: string, language?: Language) => post<Proposals>("revise", { needs, fixed, prices, current, name, request, language }),
};
