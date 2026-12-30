import { useSay } from "language/react";
import type { FormEvent, KeyboardEvent } from "react";

interface Props {
  garden: boolean;
  text: string;
  busy: boolean;
  ready: boolean;
  onText: (text: string) => void;
  onSend: () => void;
}

/** Changes in words. In the hub its own message field does this. */
export function ChangeField({ garden, text, busy, ready, onText, onSend }: Props) {
  const say = useSay();
  const can = !busy && ready && text.trim().length >= 3;
  const submit = (e: FormEvent | KeyboardEvent) => {
    e.preventDefault();
    if (can) onSend();
  };
  return (
    <form className="words" onSubmit={submit}>
      <textarea rows={1} maxLength={1000} value={text} aria-label={say("Opisz zmianę słowami", "Describe a change in words")}
        placeholder={garden ? say("Napisz, co zmienić, np. zamień trampolinę na warzywnik", "Write what to change, e.g. replace the trampoline with a vegetable bed") : say("Napisz, co zmienić, np. przesuń parking bliżej drogi", "Write what to change, e.g. move the parking closer to the road")}
        onChange={(e) => onText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) submit(e); }} />
      <button type="submit" className="main" disabled={!can}>{busy ? say("Agent pracuje…", "The agent is working…") : say("Zmień projekt", "Change the design")}</button>
    </form>
  );
}
