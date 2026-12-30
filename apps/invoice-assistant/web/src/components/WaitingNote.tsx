import { useSay } from "language/react";
import type { Waiting } from "../../../shared/types";

/** Stands beside the sums, which do not have these Invoices. A report names those without a date, and the rows of a month do not. */
export function WaitingNote({ waiting, undated, beside }: Waiting & { beside: "list" | "report" }) {
  const say = useSay();
  if (!waiting) return null;
  return (
    <p className="waiting-note">
      {say("Czekają na uzupełnienie przez człowieka i nie ma ich w sumach", "Waiting for a person to fill in their values, and not in the sums")}: <b>{waiting}</b>.
      {undated > 0 && <> {say("W tym bez odczytanej daty", "Of these without a read date")}: <b>{undated}</b>. {beside === "list"
        ? say("Mogą być z tego miesiąca albo z innego, więc nie ma ich na tej liście. Zobaczysz je, gdy wybierzesz wszystkie miesiące.", "They may be of this month or of another, so they are not on this list. Choose all months to see them.")
        : say("Mogą być z tego miesiąca albo z innego.", "They may be of this month or of another.")}</>}
    </p>
  );
}
