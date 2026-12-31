import { say } from "language";
import { zl } from "@/lib/rules";
import { type Build, kindName, KINDS, type Needs, useName } from "@/lib/types";

interface Props {
  needs: Needs;
  owned: Build;
  open: boolean;
  busy: boolean;
  onOpen: () => void;
  onClear: () => void;
}

/** The needs in short, when the builds are what the person looks at. */
export function NeedsLine({ needs, owned, open, busy, onOpen, onClear }: Props) {
  const have = KINDS.filter((k) => owned[k]).map((k) => kindName(k).toLowerCase());
  const words = [
    useName(needs.use), needs.budget === null ? say("bez budżetu", "no budget") : say(`do ${zl(needs.budget)}`, `up to ${zl(needs.budget)}`), needs.resolution,
    needs.ramGb && say(`pamięć od ${needs.ramGb} GB`, `memory from ${needs.ramGb} GB`), needs.storageGb && say(`dysk od ${needs.storageGb} GB`, `disk from ${needs.storageGb} GB`),
    needs.quiet && say("cichy", "quiet"), needs.small && say("mała obudowa", "small case"), needs.wifi && "Wi-Fi", have.length > 0 && say(`już mam: ${have.join(", ")}`, `I have: ${have.join(", ")}`), needs.wishes.trim() && say("inne życzenia", "other wishes"),
  ].filter(Boolean).join(" · ");
  return (
    <div className="needs-line" data-testid="needs-line">
      <p>{words}</p>
      <button type="button" className="s" aria-expanded={open} onClick={onOpen}>{open ? say("Zwiń potrzeby", "Fold the needs") : say("Zmień potrzeby", "Change the needs")}</button>
      <button type="button" className="s" disabled={busy} onClick={onClear}>{say("Zacznij od nowa", "Start again")}</button>
    </div>
  );
}
