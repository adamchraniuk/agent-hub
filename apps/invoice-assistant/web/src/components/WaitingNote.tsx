import { useSay } from "language/react";
import type { Waiting } from "../../../shared/types";

/** Stands beside the sums, which do not have these Invoices. */
export function WaitingNote({ waiting, undated }: Waiting) {
  const say = useSay();
  if (!waiting) return null;
  return (
    <p className="waiting-note">
      {say("Czekają na uzupełnienie przez człowieka i nie ma ich w sumach", "Waiting for a person to fill in their values, and not in the sums")}: <b>{waiting}</b>.
      {undated > 0 && <> {say("W tym bez odczytanej daty, więc mogą być z innego miesiąca", "Of these without a read date, so they may be of another month")}: <b>{undated}</b>.</>}
    </p>
  );
}
