import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { ModelCall } from "@/lib/agent/model";
import type { LayoutElement } from "@/lib/types";

const read = (path: string) => JSON.parse(readFileSync(join(process.cwd(), "fixtures", path), "utf8"));

/**
 * Answers from saved files, for tests and for a walk through the app without a key. The second variant starts with
 * a building pushed over the boundary, so the correction loop runs.
 */
export const fakeCall: ModelCall = async ({ prompt, schema }) => {
  const answer = (value: unknown) => ({ value: schema.parse(value), usage: { input: 1000, output: 500 } });
  if (prompt.startsWith("<place>")) {
    const [, city, street, number] = /(?:^|\s)w (\p{Lu}\p{L}+)(?:, (\p{Lu}\p{L}+)(?: (\d+))?)?/u.exec(prompt) ?? [];
    return answer({ city: city ?? null, street: street ?? null, number: number ?? null, precinct: null, plot: null, onlyPlace: !/dom|ogr[oó]d/i.test(prompt) });
  }
  if (prompt.startsWith("<plot>")) {
    const message = /<message>\n([\s\S]*)\n<\/message>/.exec(prompt)![1]!;
    const some = !prompt.includes("Layouts: none yet");
    const action = /inn[aą] działk/i.test(message) && !prompt.includes("already open") ? "find" : /\?\s*$/.test(message) ? "question" : /ułóż|zaprojektuj|warianty/i.test(message) || !some ? "layout" : "revise";
    const skill = /ogr[oó]d/i.test(message) ? "garden" : /bliźnia/i.test(message) ? "semi-detached-house" : /dom/i.test(message) ? "detached-house" : null;
    return answer({ action, skill, variant: /drugi/i.test(message) ? 2 : null, answer: action === "question" ? "Odpowiedź testowa, bez modelu." : null });
  }
  if (prompt.includes("<resolution>")) {
    const zone = /^Zone symbol: (\S+)/.exec(prompt)?.[1];
    const file = readdirSync(join(process.cwd(), "fixtures", "zoning")).find((f) => f.endsWith(`-${zone}.json`));
    return answer(file ? read(`zoning/${file}`) : { values: [], conditions: [], allowedBuildings: [] });
  }
  if (prompt.includes("\nSkills:\n")) {
    const ids = [...prompt.matchAll(/^- ([a-z-]+):/gm)].map((m) => m[1]!);
    const wanted = /bliźnia/i.test(prompt.split("Skills:")[0]!) ? "semi-detached-house" : ids[0]!;
    return answer({ skill: ids.includes(wanted) ? wanted : ids[0], reason: "Pasuje do opisu i strefy." });
  }
  if (prompt.startsWith("<garden>")) {
    const current = /The current layout:\n(\[.*\])$/m.exec(prompt)?.[1];
    if (prompt.includes("<edits>") && current) return answer({ rationale: "Ogród dopasowany do zmian z rysunku.", elements: JSON.parse(current) });
    const garden = read("gardens/206101_1.0013.366-46.json") as { elements: { item: string | null }[] };
    return answer(prompt.includes("<request>") ? { ...garden, elements: garden.elements.filter((e) => e.item !== "grill") } : garden);
  }
  const area = /area ([\d.]+) m2/.exec(prompt)?.[1];
  const files: Record<string, string> = { "1911.8": "0013.366-46", "1225.6": "0002.506-19", "3574.5": "0018.71-6", "1529.3": "0014.1670-15" };
  const name = files[area ?? ""];
  if (!name) throw new Error("Model testowy zna tylko cztery działki demo.");
  const variants = read(`layouts/206101_1.${name}.json`) as LayoutElement[][];
  const second = /Variant: Więcej zieleni/.test(prompt);
  let elements = variants[second ? 1 : 0]!;
  if (second && !prompt.includes("It breaks these rules") && !prompt.includes("<request>"))
    elements = elements.map((e) => (e.kind === "building" ? { ...e, x: e.x + 25 } : e));
  if (prompt.includes("<request>")) elements = elements.map((e) => (e.kind === "terrace" ? { ...e, width: e.width - 1, label: `${e.label} (mniejszy)` } : e));
  return answer({ rationale: "Budynek stoi przy linii zabudowy, a ogród zostaje jedną częścią. To odpowiedź zapisana w plikach testowych.", elements });
};
