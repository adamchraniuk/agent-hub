"use client";

import { type ReactNode, useEffect, useRef } from "react";
import { closeMenu } from "./closeMenu";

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
  useEffect(() => closeMenu(box.current!, stays), [stays]);
  return (
    <details ref={box} className={`menu ${className}`}>
      <summary>{label}</summary>
      <div>{children}</div>
    </details>
  );
}
