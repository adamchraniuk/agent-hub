import { endUsage, evalUsage } from "model-usage";
import { readCommand } from "../src/lib/agent/command";
import { resolveCall } from "../src/lib/agent/model";
import { loadSkills } from "../src/lib/skills";
import cases from "./commands.json";

/** Asks the real model what messages in the chat mean, each twice. Uses the limit of the Claude login or the API key. */
const spec = process.env.COMMAND_MODEL?.trim() || "claude-code:haiku";
evalUsage();
const call = resolveCall(spec, process.env, "command");
const PLOT = "Plot 326201_1.4119.16/9: 1 039 m², perimeter 141,78 m, narrowest width 20,90 m\nPlots that touch it: 16/8, 16/10, 15 (road)\nBuildings on the plot: 0\nZone: 3MNW (local plan)\n";
const PLAN = "Plan parameters, NOT confirmed yet:\n- powierzchnia zabudowy, najwyżej %: 30\n- wysokość, najwyżej m: 9\n- powierzchnia biologicznie czynna, co najmniej %: 50\n";
const LAYOUTS = `Layouts:
1. Duży ogród (open on the screen). Dom stoi blisko drogi, a ogród zostaje jedną częścią.
   - budynek „Dom”: 12,0 × 9,0 m
   - taras „Taras”: 5,0 × 4,0 m
   - podjazd „Podjazd”: 5,0 × 8,0 m
2. Więcej zieleni. Mniejszy dom w głębi działki.
   - budynek „Dom”: 10,0 × 9,0 m
   - taras „Taras”: 4,0 × 3,0 m`;
type Case = { text: string; layouts: boolean; found?: boolean; action: string; variant?: number; skill?: string; says?: string; add?: string[]; remove?: string[]; asks?: boolean };
const jobs = [...cases, ...cases] as Case[];
const total = jobs.length;
const skills = await loadSkills();
let right = 0;
await Promise.all(Array.from({ length: 4 }, async () => {
  for (let c = jobs.shift(); c; c = jobs.shift()) {
    const got = await readCommand(call, { shown: PLOT + (c.layouts ? PLAN + LAYOUTS : "Plan parameters: not read yet\nLayouts: none yet"), variants: c.layouts ? ["Duży ogród", "Więcej zieleni"] : [], skills, found: c.found }, c.text)
      .catch((e: Error) => ({ action: e.message, skill: null, variant: null, answer: "", add: [], remove: [], asks: false }));
    // Thanks may be answered with a word or by showing the plot. Both change nothing.
    const action = c.action === "show" ? ["show", "question"].includes(got.action) : got.action === c.action;
    const ok = action && (got.add ?? []).join() === (c.add ?? []).join() && (got.remove ?? []).join() === (c.remove ?? []).join() && (got.asks ?? false) === (c.asks ?? false) && (c.variant === undefined || got.variant === c.variant) && (!c.skill || got.skill === c.skill) && (!c.says || got.answer.toLowerCase().includes(c.says));
    if (ok) right++;
    if (!ok || c.action === "question") console.log(ok ? "ok   " : "WRONG", JSON.stringify(c), "=>", JSON.stringify(got));
  }
}));
console.log(`${spec}: ${right}/${total}`);
await endUsage();
