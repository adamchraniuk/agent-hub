import type { Say } from "language";
import { useSay } from "language/react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { addressIn, appAt } from "@/lib/apps";
import { api, messageOf } from "./api";
import { keepDraft } from "./drafts";
import { mayLeave } from "./leaving";
import { goInPage } from "./TalkLink";
import { type TalkRow, useThings } from "./Things";

export type Age = "today" | "yesterday" | "week" | "older";
const AGES: Age[] = ["today", "yesterday", "week", "older"];

/** The days are those of the person's calendar, so yesterday evening is not today. */
export function byAge<T extends Pick<TalkRow, "updatedAt">>(talks: T[], now = new Date()): { age: Age; talks: T[] }[] {
  const daysAgo = (days: number) => new Date(now.getFullYear(), now.getMonth(), now.getDate() - days).getTime();
  const [today, yesterday, week] = [daysAgo(0), daysAgo(1), daysAgo(7)];
  const ageOf = ({ updatedAt }: T): Age => { const at = Date.parse(updatedAt); return at >= today ? "today" : at >= yesterday ? "yesterday" : at >= week ? "week" : "older"; };
  return AGES.map((age) => ({ age, talks: talks.filter((talk) => ageOf(talk) === age) })).filter((group) => group.talks.length);
}

/** Titles that stand in the list more than once, so each of them needs its time. */
export const repeated = (talks: Pick<TalkRow, "title">[]): Set<string> => {
  const seen = new Set<string>();
  return new Set(talks.flatMap(({ title }) => (seen.has(title) ? [title] : (seen.add(title), []))));
};

const plain = (text: string) => text.toLowerCase().replaceAll("ł", "l").normalize("NFD").replace(/\p{M}/gu, "");
/** Every word, in any order, also typed without the Polish signs. */
export const matching = <T extends Pick<TalkRow, "title">>(talks: T[], typed: string): T[] => {
  const words = plain(typed).split(/\s+/).filter(Boolean);
  return talks.filter(({ title }) => words.every((word) => plain(title).includes(word)));
};

const question = (say: Say) => say("Usunąć tę rozmowę i jej przebiegi z huba? Artefakty, które w niej powstały, zostaną razem z danymi, które w nich są. Przy poprawionym tekście zostanie też to, jak brzmiał przed poprawkami. Usuniesz je na stronie „Artefakty”. Wysłane pliki zostaną u agenta, który je czytał.", "Delete this conversation and its runs from the hub? The artifacts made in it stay, together with the data in them. A corrected text also keeps what it was before the correction. You can delete them on the page “Artifacts”. The files that you sent stay with the agent that read them.");

const appHere = () => appAt(location.pathname, new URLSearchParams(location.search));
/** Deletes a conversation after a question. True when it is gone. */
export function useRemoveTalk() {
  const say = useSay();
  const router = useRouter();
  const { talks } = useThings();
  const [problem, setProblem] = useState("");
  const remove = async (id: string): Promise<boolean> => {
    const isOpen = () => (location.pathname === "/" || !!appHere()) && new URLSearchParams(location.search).get("c") === id;
    if ((isOpen() && !mayLeave(say)) || !confirm(question(say))) return false;
    try {
      await api(`/api/conversations/${encodeURIComponent(id)}`, { method: "DELETE" });
    } catch (e) {
      setProblem(messageOf(e));
      return false;
    }
    setProblem("");
    const app = appHere();
    const without = app ? addressIn({ ...app, talk: null }) : "/";
    if (isOpen() && !goInPage(without)) router.push(without);
    keepDraft(id, "");
    talks.reload();
    return true;
  };
  return { remove, problem };
}
