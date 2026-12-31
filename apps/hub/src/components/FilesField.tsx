"use client";

import { useSay } from "language/react";
import { type ClipboardEvent, useRef } from "react";
import { limitsOf, nobodyTakes } from "@/lib/files";
import type { Files } from "./useFiles";

/** A copy from a spreadsheet has a picture beside its text, and then the person wants the text. */
export const pasteFiles = ({ add }: Files) => (event: ClipboardEvent) => {
  const { files, types } = event.clipboardData;
  if (!files.length || (types.includes("text/plain") && types.includes("text/html"))) return;
  event.preventDefault();
  add([...files]);
};

export function AddFiles({ files: { offers, add } }: { files: Files }) {
  const say = useSay();
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <input ref={input} type="file" multiple hidden data-testid="files" accept={offers.flatMap(({ kinds }) => kinds.flatMap(({ extensions }) => extensions)).join() || undefined} onChange={({ target }) => { add([...(target.files ?? [])]); target.value = ""; }} />
      <button type="button" className="add-files" aria-label={say("Dodaj pliki", "Add files")} title={offers.map((one) => limitsOf(say, one)).join("; ") || nobodyTakes(say)} onClick={() => input.current?.click()}>
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M20 11.5 12 19.4a5 5 0 0 1-7-7l8.4-8.4a3.4 3.4 0 0 1 4.8 4.8L9.9 17a1.7 1.7 0 0 1-2.4-2.4l7.6-7.6" /></svg>
      </button>
    </>
  );
}

export function PickedFiles({ files: { offers, picked, sending, remove } }: { files: Files }) {
  const say = useSay();
  if (!picked.length) return null;
  return (
    <div className="picked">
      <ul aria-label={say("Pliki do wysłania", "Files to send")}>{picked.map(({ key, file, problem }) => (
        <li key={key} className={problem ? "bad" : undefined}><span>{file.name}{problem && <small>{problem}</small>}</span><button type="button" disabled={sending} aria-label={say(`Usuń plik: ${file.name}`, `Remove the file: ${file.name}`)} onClick={() => remove(key)}>✕</button></li>
      ))}</ul>
      <p role="status">{sending ? say("Wysyłam pliki…", "Sending the files…") : offers.map((one) => `${limitsOf(say, one)}. ${say("Najwyżej naraz", "At most at once")}: ${one.atOnce}.`).join(" ")}</p>
    </div>
  );
}
