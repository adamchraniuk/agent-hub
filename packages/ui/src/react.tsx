"use client";

import { useSay } from "language/react";
import { useEffect, useState } from "react";
import { applyMode, chooseMode, shownMode } from "./browser";
import type { Mode } from "./index";

export { Icon, type IconName } from "./icons";
export { Menu } from "./menu";

/** `chosen` comes from the server, which does not know the mode of the system. */
export function ModeSwitch({ chosen, className }: { chosen?: Mode; className?: string }) {
  const say = useSay();
  const [mode, setMode] = useState(chosen);
  useEffect(() => {
    const look = () => { applyMode(); setMode(shownMode()); };
    const system = matchMedia("(prefers-color-scheme: dark)");
    look();
    system.addEventListener("change", look);
    addEventListener("focus", look);
    return () => { system.removeEventListener("change", look); removeEventListener("focus", look); };
  }, []);
  const choose = (next: Mode) => { chooseMode(next); setMode(next); };
  return (
    <span className={className} role="group" aria-label={say("Tryb", "Mode")}>
      <button type="button" aria-pressed={mode === "light"} onClick={() => choose("light")}>{say("Jasny", "Light")}</button>
      <button type="button" aria-pressed={mode === "dark"} onClick={() => choose("dark")}>{say("Ciemny", "Dark")}</button>
    </span>
  );
}
