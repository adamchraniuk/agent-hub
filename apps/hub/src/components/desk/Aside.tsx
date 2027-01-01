import type { WaitingThing } from "@/lib/contract";

interface Props {
  title: string;
  things: WaitingThing[];
  open?: boolean;
  when: (thing: WaitingThing) => string;
  /** The words of the button. */
  does: (thing: WaitingThing) => string;
  onDo: (thing: WaitingThing) => void;
}

/** Things that do not wait for the person now. They are counted apart from the heading. */
export function Aside({ title, things, open, when, does, onDo }: Props) {
  return (
    <details className="away" open={open}>
      <summary>{title} ({things.length})</summary>
      <ul aria-label={title}>{things.map((thing) => (
        <li key={`${thing.kind} ${thing.id}`}>
          <p><b>{thing.title}</b><small>{[thing.company, when(thing)].filter(Boolean).join(" · ")}</small></p>
          <button type="button" aria-label={`${does(thing)}: ${thing.title}`} onClick={() => onDo(thing)}>{does(thing)}</button>
        </li>
      ))}</ul>
    </details>
  );
}
