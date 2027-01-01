import { useSay } from "language/react";
import { type FormEvent, useEffect, useId, useRef } from "react";
import { Menu } from "ui/react";
import { after, MAX_DAYS, polishDay } from "@/lib/waiting/later";

/** Takes the thing off the desk until a day. */
export function Later({ of, isOrder, onLater }: { of: string; isOrder: boolean; onLater: (until: string) => void }) {
  const say = useSay();
  const id = useId();
  const label = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const menu = label.current!.closest("details")!;
    const show = () => { if (menu.open) menu.querySelector(":scope > div")!.scrollIntoView({ block: "nearest" }); };
    menu.addEventListener("toggle", show);
    return () => menu.removeEventListener("toggle", show);
  }, []);
  const today = polishDay();
  const choose = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const until = String(new FormData(event.currentTarget).get("until") ?? "");
    if (until) onLater(until);
  };
  return (
    <Menu className="lft later" stays label={<span ref={label} id={id} aria-describedby={of}>{say("Odłóż", "Put off")}</span>}>
      <button type="button" onClick={() => onLater(after(today, 1))}>{say("Do jutra", "Until tomorrow")}</button>
      <button type="button" onClick={() => onLater(after(today, 7))}>{say("Na tydzień", "For a week")}</button>
      {isOrder && <p>{say("Zamówienie poczeka na Twoją decyzję i nie zostanie wysłane. Karta może w tym czasie stracić ważność. Wtedy też nic nie zostanie wysłane, a o nową poprosisz w rozmowie.", "The order waits for your decision and is not sent. The card may lose its validity in that time. Then nothing is sent either, and you can ask for a new one in the conversation.")}</p>}
      <form onSubmit={choose}>
        <label htmlFor={`${id}-day`}>{say("Do wybranego dnia", "Until a chosen day")}</label>
        <div><input id={`${id}-day`} type="date" name="until" required min={after(today, 1)} max={after(today, MAX_DAYS)} /><button type="submit">{say("Odłóż", "Put off")}</button></div>
      </form>
    </Menu>
  );
}
