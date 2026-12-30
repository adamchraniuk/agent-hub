import type { ModelCall } from "agent-models";

const between = (text: string, tag: string) => new RegExp(`<${tag}>\\n([\\s\\S]*?)\\n</${tag}>`).exec(text)?.[1] ?? "";
const NOTHING = { wants: "findings", company: null, month: null, direction: null, by: null, category: null, partner: null, number: null, state: null, finding: null, search: null, files: "other" };

/** What the agent asks a model: to understand a message, and then to put the facts into words or to write a letter about them. */
export type Asked = { system: string } & ({ kind: "read"; message: string; prompt: string } | { kind: "write"; message: string; facts: string } | { kind: "draft"; message: string; matters: string; prompt: string; /** The letter that it is to go on from. */ earlier: string | null } | { kind: "quote"; message: string; prompt: string; passages: { id: string; about: string; text: string }[] });
export interface Letter { subject: string; body: string }

/** What a model that keeps to the rules writes. */
export const letterOf = (matters: string): Letter => ({ subject: "Faktury do wyjaśnienia", body: `Dzień dobry,\n\nprosimy o pomoc w tych sprawach:\n\n${matters.split("\n").filter((line) => line.startsWith("- ")).join("\n")}\n\nPozdrawiamy,\nBiuro rachunkowe` });

const quoteOf = ({ passages: [first] }: Extract<Asked, { kind: "quote" }>) => ({ answer: `W dokumencie jest: „${first!.text}”`, used: [first!.id] });

const SHORTER = /skró|krót|krócej|zwięź|shorter|cut it down/i;

/** A model whose answers the test gives: what it understands, and what it writes. */
export function modelThat({ reads, writes, drafts = ({ matters }) => letterOf(matters), quotes = quoteOf }: { reads: (asked: Extract<Asked, { kind: "read" }>) => object; writes?: (asked: Extract<Asked, { kind: "write" }>) => string; drafts?: (asked: Extract<Asked, { kind: "draft" }>) => Letter & { asks?: string }; quotes?: (asked: Extract<Asked, { kind: "quote" }>) => { answer: string; used: string[] } }) {
  const asked: Asked[] = [];
  const call: ModelCall = async ({ system, prompt, schema }) => {
    const message = between(prompt, "message");
    if (prompt.includes("<matters>")) {
      const one = { kind: "draft" as const, system, message, matters: between(prompt, "matters"), prompt, earlier: /<earlier ([\w-]{36})>\n([\s\S]*?)\n<\/earlier \1>/.exec(prompt)?.[2] ?? null };
      asked.push(one);
      return { value: schema.parse({ asks: SHORTER.test(message) ? "shorter" : "new", ...drafts(one) }), usage: { input: 300, output: 30 } };
    }
    const passages = /<passages ([\w-]{36})>\n([\s\S]*?)\n<\/passages \1>/.exec(prompt)?.[2];
    if (passages !== undefined) {
      const one = { kind: "quote" as const, system, message, prompt, passages: passages.split("\n\n").map((part) => {
        const [, id, about, text] = /^(P\d+) \| (.*)\n([\s\S]*)$/.exec(part)!;
        return { id: id!, about: about!, text: text! };
      }) };
      asked.push(one);
      return { value: schema.parse(quotes(one)), usage: { input: 250, output: 25 } };
    }
    if (prompt.includes("<facts>")) {
      const one = { kind: "write" as const, system, message, facts: between(prompt, "facts") };
      asked.push(one);
      return { value: schema.parse({ answer: writes ? writes(one) : one.facts }), usage: { input: 200, output: 20 } };
    }
    const one = { kind: "read" as const, system, message, prompt };
    asked.push(one);
    return { value: schema.parse({ ...NOTHING, ...reads(one) }), usage: { input: 100, output: 10 } };
  };
  return { call, asked };
}

const MONTHS: [RegExp, number][] = [/stycz|january/, /lut|february/, /marz|march/, /kwie|april/, /maj|\bmay\b/, /czerw|june/, /lip|july/, /sierp|august/, /wrze|september/, /paździer|october/, /listopad|november/, /grud|december/].map((words, at) => [words, at + 1]);

/** Understands a few words, for the tests in a browser and for a look at the app without a model. */
export const fakeModel: ModelCall = modelThat({
  reads: ({ message, prompt }) => {
    const text = message.toLowerCase();
    const month = MONTHS.find(([words]) => words.test(text))?.[1];
    const last = /last month|(?:zeszł|poprzedni|ubiegł)\S+ miesi/.test(text);
    const months = between(prompt, "months").split(", ");
    const files = /^(?:dodaj|wczytaj|add|read)/.test(text) ? "done" : /razem|\btych\b|plik|together|these/.test(text) ? "about" : "other";
    const before = files === "about" && prompt.includes("<sent>") ? {} : JSON.parse(between(prompt, "previous") || "{}") as { company?: string | null; month?: string | null };
    const search = [/pudeł/.test(text) && ["pudełko", "pudełek"], /reklamac|complaint/.test(text) && ["reklamacja"], /helikopter/.test(text) && ["helikopter"]].filter((one) => !!one);
    if (search.length) return { wants: "contents", search, month: last ? months[1] : null, files };
    return {
      wants: /podat\S+ dochod|odlicz|deduct/.test(text) ? "tax" : /^(?:wyślij|send)/.test(text) ? "send" : /^(?:zatwierdź|odrzuć|usuń|approve|reject|delete)/.test(text) ? "decision" : /wiadomoś|napisz do|message|write to/.test(text) ? "message" : /raport|report/.test(text) ? "report" : /ile|koszt|wyda|sprzeda|how much|cost|sales/.test(text) ? "sums" : /pogod|weather/.test(text) ? "other" : "findings",
      company: (/piekarn|bakery/.test(text) ? "Kwarcowa Piekarnia" : /northdesk/.test(text) ? "Northdesk" : /studi|trzmiel/.test(text) ? "Studio Trzmiel" : before.company) ?? null,
      month: (last ? months[1] : month ? months.find((one) => Number(one.slice(5)) === month) : before.month) ?? null,
      direction: /sprzeda|sales/.test(text) ? "sales" : null,
      files,
      by: /kategori|categor/.test(text) ? "category" : /dostawc|supplier/.test(text) ? "partner" : null,
    };
  },
}).call;
