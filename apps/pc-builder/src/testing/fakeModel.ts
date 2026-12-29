import { readFileSync } from "node:fs";
import { join } from "node:path";
import { sayIn, spoken } from "language";
import type { ModelCall } from "@/lib/agent/model";
import { cheapestBuild } from "@/lib/cheapest";
import { minimumsSchema } from "@/lib/skills";
import { languageOfText } from "@/lib/textLanguage";
import { type Fixed, KINDS, type Needs, type Part, type Use } from "@/lib/types";

const number = (text: string, pattern: RegExp) => { const m = pattern.exec(text)?.[1]; return m ? Number(m.replace(/[\s,]/g, "")) : null; };

/** Like a real model, it answers in the language of the message. */
const answerIn = (message: string) => sayIn(languageOfText(message) ?? spoken());
const AMOUNT = /(\d{1,3}(?:,\d{3})+|\d[\d ]{2,6})\s*(?:zł|zl\b|pln\b|zloty\b)/i;

const DIFFERENCE = new RegExp(`${AMOUNT.source}\\s*(więcej|more|mniej|less)`, "i");

/** Answers without a model, for tests and for a look at the app without an account. It reads a few words and picks the cheapest build that works. */
export const fakeCall: ModelCall = async ({ system, prompt, schema }) => {
  if (prompt.startsWith("<builds>")) {
    const message = /<message>\n([\s\S]*)\n<\/message>/.exec(prompt)![1]!;
    const action = /^(?:bior[eę]|i'll take)\b/i.test(message.replace("ę", "e")) ? "choose" : /\?\s*$/.test(message) ? "question" : /nowy|od nowa|drugi komputer|\bnew (?:computer|pc)|start again|another computer/i.test(message) ? "new" : "change";
    const difference = number(message, DIFFERENCE);
    const less = /mniej|less/i.test(DIFFERENCE.exec(message)?.[2] ?? "");
    return schema.parse({ action, budget: difference === null ? number(message, AMOUNT) : null, budgetChange: difference === null ? null : less ? -difference : difference, build: action === "choose" ? message.replace(/^(?:i'll take|\S+)\s+/i, "") : null, answer: action === "question" ? answerIn(message)("Odpowiedź testowa, bez modelu.", "A test answer, without a model.") : null });
  }
  if (prompt.startsWith("<text>")) {
    const has = (pattern: RegExp) => pattern.test(prompt);
    const text = prompt.replace(/<\/?text>/g, "");
    const english = languageOfText(text) === "en";
    const budget = number(prompt, AMOUNT);
    return schema.parse({
      use: has(/wideo|grafik|foto|video|photo|graphic design/i) ? "creator" : has(english ? /\bgam(?:es?|ing)\b|\bplay/i : /gra|gier|\bgaming\b/i) ? "gaming" : "office", budget, resolution: has(/4k/i) ? "4k" : has(/1440p/i) ? "1440p" : null,
      quiet: has(/cich|\bquiet|\bsilent/i), small: has(/mał|\bsmall/i), wifi: has(/wi-?fi/i), ramGb: null, storageGb: null, wishes: "",
      owned: has(/mam( już)? obudowę|\bhave a case|already have (?:a|the|my) case/i) ? [{ kind: "case", name: answerIn(text)("Moja obudowa", "My case") }] : [], question: budget ? null : answerIn(text)("Ile możesz wydać?", "How much can you spend?"),
    });
  }
  const catalog = JSON.parse(readFileSync(join(process.cwd(), "catalog", "parts.json"), "utf8")) as Part[];
  const listed = catalog.filter((p) => prompt.includes(`\n${p.id} | `));
  const fixed: Fixed = Object.fromEntries([...(/FIXED:\n([\s\S]*?)<catalogue>/.exec(prompt)?.[1] ?? "").matchAll(/^- (\w+): (.*)$/gm)].map((m) => {
    const known = catalog.find((p) => m[2]!.startsWith(`${p.id} | `));
    return [m[1], m[2]!.startsWith("none") ? null : known ? { id: known.id, owned: m[2]!.includes("the user has it") } : { unlisted: "?" }];
  }));
  const minimums = minimumsSchema.parse(JSON.parse(/Required at least: (\{.*\})/.exec(prompt)![1]!));
  const wanted = /Must be: (.*)/.exec(prompt)![1]!;
  const needs: Needs = {
    use: /Purpose: (\w+)/.exec(prompt)![1] as Use, resolution: (/monitor (\w+)/.exec(prompt)?.[1] ?? null) as Needs["resolution"], budget: null,
    quiet: wanted.includes("quiet") || /Variant: (?:Cichy|Quiet)/.test(prompt), small: wanted.includes("small"), wifi: wanted.includes("Wi-Fi"),
    ramGb: number(prompt, /Memory: at least (\d+)/), storageGb: number(prompt, /Disk: at least (\d+)/), wishes: "",
  };
  const from = [...listed, ...catalog.filter((p) => Object.values(fixed).some((s) => s && "id" in s && s.id === p.id))];
  const found = cheapestBuild(from, fixed, needs, minimums) ?? cheapestBuild(from, fixed, { ...needs, quiet: false }, minimums);
  const pick = Object.fromEntries(KINDS.filter((k) => !(k in fixed)).map((k) => {
    const slot = found?.build[k];
    return [k, slot && "id" in slot ? slot.id : ["gpu", "cooler"].includes(k) ? null : (listed.find((p) => p.kind === k)?.id ?? null)];
  }));
  const say = sayIn(system.includes("simple English") ? "en" : "pl");
  return schema.parse({ parts: pick, reasons: Object.fromEntries(Object.keys(pick).map((k) => [k, say("Najtańsza część, która pasuje.", "The cheapest part that works.")])), summary: say("Odpowiedź testowa, bez modelu: najtańszy zestaw, który spełnia wymagania.", "A test answer, without a model: the cheapest build that meets the requirements.") });
};
