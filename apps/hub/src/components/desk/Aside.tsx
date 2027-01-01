import { useSay } from "language/react";
import { useState } from "react";
import type { WaitingThing } from "@/lib/contract";
import type { Row } from "@/lib/waiting/order";
import { titleOf } from "./words";

interface Props {
  title: string;
  rows: Row[];
  when: (thing: WaitingThing) => string;
  /** The words of the button. */
  does: (row: Row) => string;
  onDo: (row: Row) => void;
}

/** What does not wait for the person now. It is counted apart from the heading, and stays closed until the person opens it. */
export function Aside({ title, rows, when, does, onDo }: Props) {
  const say = useSay();
  const [open, setOpen] = useState(false);
  if (!rows.length) return null;
  return (
    <details className="away" open={open} onToggle={({ currentTarget }) => setOpen(currentTarget.open)}>
      <summary>{title} ({rows.length})</summary>
      <ul aria-label={title}>{rows.map((row) => {
        const first = row.things[0]!;
        const name = titleOf(say, row);
        return (
          <li key={row.key}>
            <p><b>{name}</b><small>{[first.company, when(first)].filter(Boolean).join(" · ")}</small></p>
            <button type="button" aria-label={`${does(row)}: ${name}`} onClick={() => onDo(row)}>{does(row)}</button>
          </li>
        );
      })}</ul>
    </details>
  );
}
