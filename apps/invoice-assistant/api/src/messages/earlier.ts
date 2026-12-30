import { type Language, say } from "language";
import { z } from "zod";
import { type InvoiceSummary, MAX_BODY, MAX_SUBJECT, type OpenMessage } from "../../../shared/types.ts";
import { cleanName } from "../core/cleanName.ts";
import { aboutOf } from "../findings/findingRow.ts";
import type { Letter, Matters } from "./letter.ts";

/** The letter that a new version goes on from. Its Findings may be old, so it is never the truth about the Invoices. */
export interface Earlier extends Letter {
  /** Sentences that the person wrote or changed. The user decided: they stay as they are, and their numbers are the person's own affair. */
  own: string[];
  /** How many of them are left out, because their matter no longer waits. */
  dropped: number;
  /** What the person wrote in place of the usual greeting and signature. */
  greeting?: string;
  signature?: string;
  /** Its draft, unless it was sent or is only a card in the chat. */
  draft?: OpenMessage;
}

export const greeting = () => say("Dzień dobry,", "Hello,");
export const signature = () => say("Pozdrawiamy,\nBiuro rachunkowe", "Kind regards,\nYour accounting office");
export const flat = (text: string) => text.replace(/\s+/g, " ").toLowerCase();

function partsOf(body: string): { greeting: string; text: string; signature: string } {
  const first = body.startsWith(greeting()) ? greeting() : (/^[^\n.?:]{1,60}[,!](?=\s*\n)/.exec(body)?.[0] ?? "");
  const rest = body.slice(first.length).trim();
  const last = rest.endsWith(signature()) ? signature() : (/(?<=\n\s*\n)(?!- )[^\n]{1,60}(?:\n[^\n]{1,60}){0,3}$/.exec(rest)?.[0] ?? "");
  const isSignature = last && !/[.?:;]$/.test(last);
  return { greeting: first, text: (isSignature ? rest.slice(0, -last.length) : rest).trim(), signature: isSignature ? last : "" };
}

/** The usual greeting and signature around the text of a letter. */
const around = (text: string) => [greeting(), text, signature()].join("\n\n");
/** How many words a letter has without its greeting and signature. */
export const wordsIn = (body: string) => countWords(partsOf(body).text);
export const countWords = (text: string) => text.split(/\s+/).filter((word) => /[\p{L}\p{N}]/u.test(word)).length;

const sentencesOf = (text: string) => text.split("\n").flatMap((line) => line.replace(/^\s*[-•]\s*/, "").split(/(?<=[.!?])\s+(?=[\p{Lu}„"])|(?<=(?:\p{L}{4}|\d\d|\))[.!?])\s+/u)).map((one) => one.trim()).filter((one) => /\p{L}/u.test(one));

const card = z.object({ company: z.string(), subject: z.string(), body: z.string() });
/** The key of the message on the last card, which the app's own screen sends without naming the artifact. */
export const keyOnCard = (last: unknown) => z.object({ view: z.object({ message: z.string().max(200) }) }).safeParse(last).data?.view.message;
/** The letter on the last card of the conversation, for the same Company only. Nobody knows whose words are in it, so none are the person's. */
export function fromCard(last: unknown, { company }: Matters): Earlier | null {
  const { data } = card.safeParse(last);
  return data?.company === company.name ? { subject: data.subject.slice(0, MAX_SUBJECT), body: data.body.slice(0, MAX_BODY), own: [], dropped: 0 } : null;
}

const inflected = (name: string) => new RegExp(`(?<!\\p{L})${name.split(" ").map((word) => (/^\p{L}{5,}$/u.test(word) ? `${word.slice(0, -2)}\\p{L}{0,4}` : word.replace(/[\\^$.*+?()[\]{}|/]/g, "\\$&"))).join(" ")}(?!\\p{L})`, "u");
/** `said` is flat. */
export const isNamed = (partner: string, said: string) => said.includes(flat(partner)) || inflected(flat(partner)).test(said);

/** A supplier, a buyer or an Invoice of the earlier letter without an open matter now, that these words name. */
export function cameBack(earlier: string, words: string, { company, findings, invoices }: Matters): string | undefined {
  const about = findings.map((one) => aboutOf(invoices, one));
  const [before, said] = [flat(earlier), flat(words)];
  const open = [company.name, ...about.map(({ partner }) => partner)].map(flat);
  const partners = [...new Set(invoices.map(({ partner }) => cleanName(partner)))].filter((partner) => partner && !open.some((one) => one.includes(flat(partner))));
  const named = (number: string) => { const one = flat(cleanName(number)); return one.length > 3 && before.includes(one) && said.includes(one); };
  return partners.find((partner) => isNamed(partner, before) && isNamed(partner, said))
    ?? invoices.map(({ number }: InvoiceSummary) => number).find((number) => named(number) && !about.some((one) => one.number.includes(number)));
}

/** A saved draft with the words of the person in it. `drafted` is the letter as the agent wrote it, without them. */
export function fromDraft(message: OpenMessage, drafted: string | null, language: Language, matters: Matters): Earlier {
  const { subject, body, sentAt, language: written } = message.content;
  const [now, then] = [partsOf(body), drafted === null ? null : partsOf(drafted)];
  // In a letter in another language they would be the sentences that nobody translated.
  const isMine = then && written === language;
  const known = new Set(isMine ? sentencesOf(then.text).map(flat) : []);
  const mine = isMine ? sentencesOf(now.text).filter((one) => !known.has(flat(one))) : [];
  const own = mine.filter((one) => !cameBack(drafted!, one, matters));
  return {
    subject, body: written === language ? around(now.text) : body, own, dropped: mine.length - own.length,
    ...(isMine && now.greeting !== then.greeting && { greeting: now.greeting }), ...(isMine && now.signature !== then.signature && { signature: now.signature }),
    ...(!sentAt && { draft: message }),
  };
}

const escaped = (text: string) => text.split(/\s+/).map((word) => word.replace(/[\\^$.*+?()[\]{}|/]/g, "\\$&")).join("\\s+");
export const lacksOwn = (body: string, { own }: Earlier) => own.find((one) => !flat(body).includes(flat(one)));
/** What the agent answers for: the letter without the sentences of the person. */
export const withoutOwn = (body: string, earlier: Earlier | null) => (earlier?.own ?? []).toSorted((a, b) => b.length - a.length).reduce((rest, one) => rest.replace(new RegExp(escaped(one), "iu"), " "), body);

/** The letter of the program with the sentences of the person, which come first. */
export const addOwn = (body: string, { own }: Earlier) => (own.length ? body.replace(`${greeting()}\n\n`, () => `${greeting()}\n\n${own.join(" ")}\n\n`) : body);

/** The greeting and the signature of the person in place of the usual ones. */
export function framed(body: string, { greeting: first = greeting(), signature: last = signature() }: Earlier): string {
  const { text } = partsOf(body);
  return [first, text, last].filter(Boolean).join("\n\n");
}
