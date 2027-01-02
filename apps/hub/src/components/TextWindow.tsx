"use client";

import { useSay } from "language/react";
import Link from "next/link";
import { useEffect } from "react";
import type { ArtifactData, ArtifactVersion, ArtifactView, TextBefore, TextData } from "@/lib/contract";
import { dated, useApi } from "./api";
import { TextCompare } from "./TextCompare";

interface Props {
  data: TextData;
  /** Missing until the answer is saved, and in answers from before the Artifacts. */
  artifact: ArtifactData | undefined;
  before: TextBefore | null;
  /** Another version than the one on the card. */
  picked: number | undefined;
  onPick: (version: number | undefined) => void;
  /** Only for the last text of the conversation, because the agent works on that one. */
  onAsk?: (text: string) => unknown;
  onSave?: (words: string, act: Record<string, unknown>) => Promise<boolean>;
  busy: boolean;
  answered: string;
}

export function TextWindow({ data, artifact, before, picked, onPick, onAsk, onSave, busy, answered }: Props) {
  const say = useSay();
  const url = artifact?.id ? `/api/artifacts/${encodeURIComponent(artifact.id)}` : null;
  const list = useApi<ArtifactView>(url);
  const { reload } = list;
  useEffect(reload, [artifact?.version, reload]);
  /** The hub also knows what the text was before when the conversation goes on from a version made elsewhere. */
  const asked = picked ?? (before ? undefined : artifact?.version);
  const other = useApi<ArtifactVersion>(url && asked ? `${url}/versions/${asked}` : null);
  const now = picked ?? artifact?.version;
  const versions = (
    <>
      {onAsk && <section aria-label={say("Nowa wersja", "New version")}><h3>{say("Nowa wersja", "New version")}</h3><div className="row">
        <button type="button" disabled={busy} onClick={() => onAsk(say("Popraw to jeszcze raz", "Correct it again"))}>{say("Popraw jeszcze raz", "Correct again")}</button>
        <button type="button" disabled={busy} onClick={() => onAsk(say("A teraz przetłumacz to", "Now translate it"))}>{say("Przetłumacz", "Translate")}</button>
      </div></section>}
      {artifact?.id && <section aria-label={say("Wersje", "Versions")}><h3>{say("Wersje", "Versions")}</h3>
        {list.error && <p className="quiet">{list.error}</p>}
        {list.data && <ul className="versions-list">{list.data.versions.map(({ version, createdAt }) => (
          <li key={version}><button type="button" aria-current={version === now || undefined} onClick={() => onPick(version === artifact.version ? undefined : version)}><strong>{say(`Wersja ${version}`, `Version ${version}`)}</strong><small>{dated(createdAt)}</small></button></li>
        ))}</ul>}
        {list.data && now && <p className="quiet"><Link href={`/artifacts/${artifact.id}?v=${now}`}>{say(`Otwórz wersję ${now} w Artefaktach`, `Open version ${now} in Artifacts`)}</Link></p>}
      </section>}
    </>
  );
  if (picked && !other.data) return <>{other.error ? <p className="problem">{other.error}</p> : <p className="quiet" role="status">{say("Wczytuję wersję…", "Loading the version…")}</p>}<div className="text-compare"><div className="text-more">{versions}</div></div></>;
  return <TextCompare key={picked ?? "now"} onAsk={onAsk} onSave={onSave} busy={busy} answered={answered} data={picked ? (other.data!.content as TextData) : data} before={before && !picked ? before : other.data ? other.data.before : asked && url && !other.error ? undefined : null}>{versions}</TextCompare>;
}
