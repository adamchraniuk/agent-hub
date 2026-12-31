import { useEffect, useState } from "react";
import type { MessageList } from "../../../shared/types";

type Message = MessageList["messages"][number];
interface Request {
  company: string | null;
  month: string | null;
  /** The messages that were there before it. */
  known: string[];
  /** The agent works no more, so what is not there by now will not come. */
  settled: boolean;
  state: "writing" | "missing" | "done";
  draft?: string;
}
export interface Letter {
  state: "none" | "writing" | "missing" | "draft";
  /** Opens the draft that is there, or asks the agent for one. */
  onWrite: () => void;
}
export type LetterOf = (company: string | null, month: string | null) => Letter;

interface Props {
  messages: Message[];
  /** `messages` are still from before the last change. */
  stale: boolean;
  ask: (company: string | null, month: string | null) => void;
  open: (id: string) => void;
  onReady: (draft: Message) => void;
  onMissing: () => void;
}

const keyOf = (company: string | null, month: string | null) => `${company} ${month}`;

/** The drafts for which the person asked with a button. They go on with other matters while the agent writes. */
export function useLetters({ messages, stale, ask, open, onReady, onMissing }: Props) {
  const [requests, setRequests] = useState<Record<string, Request>>({});
  const unsent = messages.filter(({ sentAt }) => !sentAt);
  const draftOf = (company: string | null, month: string | null) =>
    unsent.find((one) => one.companyId === company && one.month === month) ?? unsent.find(({ id }) => id === requests[keyOf(company, month)]?.draft);
  /** The agent may have understood another month, or chosen the Company itself. */
  const answerTo = ({ company, month, known }: Request) => draftOf(company, month) ?? unsent.find((one) => !known.includes(one.id) && (!company || one.companyId === company));

  useEffect(() => {
    for (const [key, request] of Object.entries(requests)) {
      if (request.state === "done") continue;
      const draft = answerTo(request);
      if (!draft && (request.state === "missing" || !request.settled || stale)) continue;
      setRequests((all) => ({ ...all, [key]: { ...request, state: draft ? "done" : "missing", draft: draft?.id } }));
      if (draft) onReady(draft);
      else onMissing();
    }
  });

  const letterOf: LetterOf = (company, month) => {
    const [draft, request] = [draftOf(company, month), requests[keyOf(company, month)]];
    const state = draft ? "draft" : !request || request.state === "done" ? "none" : request.state;
    return {
      state,
      onWrite: () => {
        if (draft) return open(draft.id);
        if (state === "writing") return;
        setRequests((all) => ({ ...all, [keyOf(company, month)]: { company, month, known: messages.map(({ id }) => id), settled: false, state: "writing" } }));
        ask(company, month);
      },
    };
  };
  /** The agent has answered or could not be asked. `busy`: it still works on something. */
  const settle = (busy: boolean) => setRequests((all) => Object.fromEntries(Object.entries(all).map(([key, request]) => [key, { ...request, settled: !busy }])));
  return { letterOf, settle, unsent: unsent.length };
}
