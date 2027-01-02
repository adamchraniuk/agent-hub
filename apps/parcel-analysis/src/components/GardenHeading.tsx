import { useSay } from "language/react";
import { named } from "@/lib/names";
import type { headline } from "@/lib/rules/headline";

interface Props {
  wrong: ReturnType<typeof headline>;
  disabled: boolean;
  /** An element is being moved now. */
  trying: boolean;
  onTry: (id: string) => void;
}

export function GardenHeading({ wrong, disabled, trying, onTry }: Props) {
  const say = useSay();
  const move = wrong?.move;
  return (
    <div className={trying ? "headline trying" : "headline"} data-testid="headline">
      <div>
        <h2>{wrong ? wrong.text : say("Ogród spełnia sprawdzone zasady", "The garden meets the checked rules")}</h2>
        {wrong && <p>{named(wrong.rule.title)} <small>({named(wrong.rule.source)})</small></p>}
      </div>
      {move && !trying && <button type="button" className="main" disabled={disabled} onClick={() => onTry(move)}>{say("Przesuń", "Move it")}</button>}
    </div>
  );
}
