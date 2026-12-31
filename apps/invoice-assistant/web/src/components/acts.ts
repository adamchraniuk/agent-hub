import { useSay } from "language/react";
import { createContext, type ReactNode, useContext } from "react";
import type { Decided, FindingKind, Undone } from "../../../shared/types";
import { send } from "./api";
import { useAction } from "./useAction";
import { numberName } from "./words";

/** What the message at the bottom says, with one thing to do about it. */
export interface Told {
  text: ReactNode;
  action?: { label: string; run: () => void };
  /** Waits for the person, because something was not done. */
  stays?: boolean;
}
export type Open = (invoice: string, point?: FindingKind) => void;

/** Everything on the screen that changes Invoices and their Findings, one at a time. Each gives false when it did not work. */
export function useMakeActs({ refresh, tell, open, isStale }: { refresh: () => void; tell: (told: Told | null) => void; open: Open; isStale: boolean }) {
  const say = useSay();
  const { busy, error, run, clear } = useAction();
  const listed = (skipped: { number: string; why: string }[], why: string, text: string) => {
    const numbers = skipped.filter((one) => one.why === why).map((one) => numberName(say, one));
    return numbers.length > 0 && `${text}: ${numbers.join(", ")}.`;
  };
  const change = (work: () => Promise<Told>) => run(async () => {
    tell(null);
    try {
      tell(await work());
    } finally {
      refresh();
    }
  });

  const undo = (ids: string[]): Promise<boolean> => change(async () => {
    const { changed, skipped } = await send<Undone>("invoices/undo", { ids });
    const other = skipped.find((one) => one.other)?.other;
    return {
      stays: skipped.length > 0,
      text: [
        changed.length > 0 && `${say("Cofnięte decyzje", "Decisions taken back")}: ${changed.length}.`,
        listed(skipped, "taken", say("Nie cofnięto, bo w biurze jest już druga faktura z tym numerem. Najpierw odrzuć tamtą", "Not taken back, because the office already has another invoice with this number. Reject that one first")),
        listed(skipped, "undecided", say("Te faktury nie miały już decyzji", "These invoices had no decision any more")),
      ].filter(Boolean).join(" "),
      ...(other && { action: { label: say("Pokaż drugą", "Show the other one"), run: () => open(other) } }),
    };
  });
  const decide = (ids: string[], state: "approved" | "rejected") => change(async () => {
    const { changed, skipped } = await send<Decided>("invoices/decide", { ids, state });
    return {
      stays: skipped.length > 0,
      text: [
        `${state === "approved" ? say("Zatwierdzone faktury", "Invoices approved") : say("Odrzucone faktury", "Invoices rejected")}: ${changed.length}.`,
        listed(skipped, "findings", say("Pominięte, bo mają otwarte uwagi", "Left out, because they have open findings")),
        listed(skipped, "unsure", say("Pominięte, bo model nie odczytał wszystkiego", "Left out, because the model did not read everything")),
        listed(skipped, "decided", say("Pominięte, bo decyzja już zapadła", "Left out, because they were decided before")),
      ].filter(Boolean).join(" "),
      ...(changed.length > 0 && { action: { label: say("Cofnij", "Undo"), run: () => void undo(changed) } }),
    };
  });
  const reopen = (finding: string) => change(async () => {
    await send(`findings/${finding}/reopen`, {});
    return { text: say("Uwaga jest znowu otwarta.", "The finding is open again.") };
  });
  const close = (finding: string, reason: string) => change(async () => {
    await send(`findings/${finding}/close`, { reason });
    return { text: say("Uwaga jest zamknięta.", "The finding is closed."), action: { label: say("Cofnij", "Undo"), run: () => void reopen(finding) } };
  });
  const pay = (invoice: string, paid: boolean): Promise<boolean> => change(async () => {
    await send(`invoices/${invoice}/paid`, { paid });
    return paid
      ? { text: say("Oznaczono jako zapłaconą.", "Marked as paid."), action: { label: say("Cofnij", "Undo"), run: () => void pay(invoice, false) } }
      : { text: say("Faktura nie jest już oznaczona jako zapłacona.", "The invoice is no longer marked as paid.") };
  });
  return { busy: busy || isStale, error, clear, decide, undo, close, reopen, pay, tell, open, refresh };
}

export const Acts = createContext<ReturnType<typeof useMakeActs> | null>(null);
export const useActs = () => useContext(Acts)!;
