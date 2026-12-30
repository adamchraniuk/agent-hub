import { endUsage, evalUsage } from "model-usage";
import { readCommand } from "../src/lib/agent/command";
import { resolveCall } from "../src/lib/agent/model";
import cases from "./commands.json";

/** Asks the real model what messages in the chat mean, each twice. Uses the limit of the Claude login or the API key. */
const spec = process.env.MODEL?.trim() || "claude-code:haiku";
evalUsage();
const call = resolveCall(spec, process.env, "command");
const facts = {
  budget: 9000,
  builds: ["Najwięcej mocy w budżecie", "Cichy i z zapasem"],
  shown: `Needs: gry · do 9000 zł · 1440p
## Najwięcej mocy w budżecie (selected on the screen)
Sum: 8 912 zł, zostaje 88 zł
- Procesor: AMD Ryzen 7 9700X, 1 299 zł. Szybki w grach.
- Karta graficzna: GeForce RTX 5070, 2 899 zł. Płynna gra w 1440p.
- Dysk: SanDisk Optimus 1TB, 612 zł. Miejsce na kilka gier.
Check: Nic się nie wyklucza, do sprawdzenia: 1. Wtyczki karty: Brak danych o zasilaczu.
## Cichy i z zapasem
Sum: 8 640 zł, zostaje 360 zł
- Procesor: AMD Ryzen 5 9600X, 999 zł. Mało się grzeje.
- Karta graficzna: Radeon RX 9070, 2 749 zł. Cicha pod obciążeniem.
- Dysk: SanDisk Optimus 1TB, 612 zł. Miejsce na kilka gier.
Check: Części pasują do siebie według sprawdzonych reguł.`,
};
const jobs = [...cases, ...cases] as { text: string; action: string; build?: string; budget?: number | null; says?: string }[];
const plain = (s: string) => s.replace(/[\s\u00a0]|(?<=\d),(?=\d{3})/g, "");
const total = jobs.length;
let right = 0;
await Promise.all(Array.from({ length: 4 }, async () => {
  for (let c = jobs.shift(); c; c = jobs.shift()) {
    const got = await readCommand(call, facts, c.text).catch((e: Error) => ({ action: e.message, budget: null, build: null, answer: "" }));
    const ok = got.action === c.action && (c.budget === undefined || got.budget === c.budget) && (!c.build || got.build === c.build) && (!c.says || plain(got.answer ?? "").includes(plain(c.says)));
    if (ok) right++;
    if (!ok || c.action === "question") console.log(ok ? "ok   " : "WRONG", JSON.stringify(c), "=>", JSON.stringify(got));
  }
}));
console.log(`${spec}: ${right}/${total}`);
await endUsage();
