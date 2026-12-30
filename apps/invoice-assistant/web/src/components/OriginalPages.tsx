import { useSay } from "language/react";
import { useState } from "react";
import type { Invoice } from "../../../shared/types";

/** Pictures that the API makes of the file, so nothing from the file itself runs here. */
export function OriginalPages({ invoice: { id, pages, original } }: { invoice: Invoice }) {
  const say = useSay();
  const [large, setLarge] = useState(false);
  const [broken, setBroken] = useState(false);
  return (
    <section className={large ? "original large" : "original"} aria-label={say("Oryginał", "Original")}>
      <p className="top-line">
        <a href={`/api/invoices/${id}/original`} download={original ?? undefined}>{original}</a>
        <button type="button" className="small" aria-pressed={large} onClick={() => setLarge(!large)}>{large ? say("Dopasuj", "Fit") : say("Powiększ", "Enlarge")}</button>
      </p>
      {broken && <p role="alert" className="problem">{say("Nie udało się pokazać oryginału. Możesz pobrać plik.", "The original could not be shown. You can download the file.")}</p>}
      <div className="sheets" tabIndex={0} role="group" aria-label={say("Strony oryginału", "Pages of the original")}>
        {Array.from({ length: pages }, (_, at) => (
          <img key={at} src={`/api/invoices/${id}/pages/${at + 1}`} alt={`${say("Strona", "Page")} ${at + 1}`} onError={() => setBroken(true)} />
        ))}
      </div>
    </section>
  );
}
