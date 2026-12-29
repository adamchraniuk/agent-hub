import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { ModelCall } from "@/lib/agent/model";
import { cheapestBuild } from "@/lib/cheapest";
import { minimumsSchema } from "@/lib/skills";
import { type Fixed, KINDS, type Needs, type Part, type Use } from "@/lib/types";

const number = (text: string, pattern: RegExp) => { const m = pattern.exec(text)?.[1]; return m ? Number(m.replace(/\s/g, "")) : null; };

/** Answers without a model, for tests and for a look at the app without an account. It reads a few words and picks the cheapest build that works. */
export const fakeCall: ModelCall = async ({ prompt, schema }) => {
  if (prompt.startsWith("<builds>")) {
    const message = /<message>\n([\s\S]*)\n<\/message>/.exec(prompt)![1]!;
    const action = /^bior[eę]/i.test(message) ? "choose" : /\?\s*$/.test(message) ? "question" : /nowy|od nowa|drugi komputer/i.test(message) ? "new" : "change";
    return schema.parse({ action, budget: number(message, /(\d[\d ]{2,6})\s*zł/), build: action === "choose" ? message.replace(/^\S+\s+/, "") : null, answer: action === "question" ? "Odpowiedź testowa, bez modelu." : null });
  }
  if (prompt.startsWith("<text>")) {
    const has = (pattern: RegExp) => pattern.test(prompt);
    const budget = number(prompt, /(\d[\d ]{2,6})\s*zł/);
    return schema.parse({
      use: has(/wideo|grafik|foto/i) ? "creator" : has(/gra|gier/i) ? "gaming" : "office", budget, resolution: has(/4k/i) ? "4k" : has(/1440p/i) ? "1440p" : null,
      quiet: has(/cich/i), small: has(/mał/i), wifi: has(/wi-?fi/i), ramGb: null, storageGb: null, wishes: "",
      owned: has(/mam( już)? obudowę/i) ? [{ kind: "case", name: "Moja obudowa" }] : [], question: budget ? null : "Ile możesz wydać?",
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
    quiet: wanted.includes("quiet") || prompt.includes("Variant: Cichy"), small: wanted.includes("small"), wifi: wanted.includes("Wi-Fi"),
    ramGb: number(prompt, /Memory: at least (\d+)/), storageGb: number(prompt, /Disk: at least (\d+)/), wishes: "",
  };
  const from = [...listed, ...catalog.filter((p) => Object.values(fixed).some((s) => s && "id" in s && s.id === p.id))];
  const found = cheapestBuild(from, fixed, needs, minimums) ?? cheapestBuild(from, fixed, { ...needs, quiet: false }, minimums);
  const pick = Object.fromEntries(KINDS.filter((k) => !(k in fixed)).map((k) => {
    const slot = found?.build[k];
    return [k, slot && "id" in slot ? slot.id : ["gpu", "cooler"].includes(k) ? null : (listed.find((p) => p.kind === k)?.id ?? null)];
  }));
  return schema.parse({ parts: pick, reasons: Object.fromEntries(Object.keys(pick).map((k) => [k, "Najtańsza część, która pasuje."])), summary: "Odpowiedź testowa, bez modelu: najtańszy zestaw, który spełnia wymagania." });
};
