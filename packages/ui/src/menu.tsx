"use client";

import { type ReactNode, useEffect, useRef } from "react";
import { closeMenu } from "./closeMenu";

interface Props {
  label: ReactNode;
  /** Shown by the pointer, for a label that can lose its words. */
  title?: string;
  /** Beside `menu`: `lft` opens to the right, `upw` above. */
  className?: string;
  /** Stays open after a click, for a menu of checkboxes. */
  stays?: boolean;
  children: ReactNode;
}

/** A menu of buttons that a click outside, Escape or a choice closes. */
export function Menu({ label, title, className = "", stays = false, children }: Props) {
  const box = useRef<HTMLDetailsElement>(null);
  useEffect(() => closeMenu(box.current!, stays), [stays]);
  return (
    <details ref={box} className={`menu ${className}`}>
      <summary title={title}>{label}</summary>
      <div>{children}</div>
    </details>
  );
}
