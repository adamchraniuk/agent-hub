import { useSay } from "language/react";
import { type ReactNode, useEffect, useRef } from "react";
import { Icon } from "ui/react";

interface Props {
  title: string;
  /** Opened by a button, so the keyboard goes on inside. A click on the drawing leaves the focus there. */
  takesFocus: boolean;
  back?: { label: string; onClick: () => void };
  onClose: () => void;
  children: ReactNode;
}

export function Panel({ title, takesFocus, back, onClose, children }: Props) {
  const say = useSay();
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (!takesFocus) return;
    const from = document.activeElement;
    heading.current?.focus({ preventScroll: true });
    return () => { if (document.activeElement === document.body && from instanceof HTMLElement && from.isConnected) from.focus({ preventScroll: true }); };
  }, []);
  return (
    <aside className="details" aria-label={say("Szczegóły", "Details")}>
      <button type="button" className="s shut" aria-label={say("Zamknij panel", "Close the panel")} onClick={onClose}><Icon name="close" /></button>
      {back && <button type="button" className="txt" onClick={back.onClick}>{back.label}</button>}
      <h2 ref={heading} tabIndex={-1}>{title}</h2>
      {children}
    </aside>
  );
}
