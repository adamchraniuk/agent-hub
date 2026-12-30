"use client";

import { type ReactNode, useEffect, useRef } from "react";

interface Props {
  label: ReactNode;
  /** Beside `menu`: `lft` opens to the right, `upw` above. */
  className?: string;
  /** Stays open after a click, for a menu of checkboxes. */
  stays?: boolean;
  children: ReactNode;
}

/** A menu of buttons that a click outside, Escape or a choice closes. */
export function Menu({ label, className = "", stays = false, children }: Props) {
  const box = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const shut = (e: Event) => { if (box.current?.open && !box.current.contains(e.target as Node)) box.current.open = false; };
    document.addEventListener("pointerdown", shut);
    document.addEventListener("focusin", shut);
    return () => { document.removeEventListener("pointerdown", shut); document.removeEventListener("focusin", shut); };
  }, []);
  return (
    <details ref={box} className={`menu ${className}`}
      onKeyDown={(e) => {
        if (e.key !== "Escape" || !box.current?.open) return;
        e.stopPropagation();
        box.current.open = false;
        box.current.querySelector("summary")?.focus();
      }}>
      <summary>{label}</summary>
      <div onClick={(e) => { if (!stays && box.current && (e.target as Element).closest("button")) box.current.open = false; }}>{children}</div>
    </details>
  );
}
