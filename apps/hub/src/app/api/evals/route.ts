import { say } from "language";
import { actingFor, person } from "@/lib/access";
import { agents } from "@/lib/agents/registry";
import { AGENT_IDS, agentNames, type EvalView } from "@/lib/contract";
import { AgentProblem } from "@/lib/http";
import { respond } from "@/lib/respond";
import { store } from "@/lib/store/db";

export const dynamic = "force-dynamic";

async function marks(): Promise<EvalView> {
  const runs = await store().runs({ marked: true }, 5000);
  const rows = [...AGENT_IDS, "hub" as const].flatMap((id) => {
    const mine = runs.filter((r) => r.agentId === id);
    return mine.length ? [{ subject: agentNames(say)[id], passed: mine.filter((r) => r.mark === "good").length, total: mine.length }] : [];
  });
  return { source: "hub", title: say("Oceny odpowiedzi w czacie", "Marks of the answers in the chat"), ...(rows.length ? { rows } : { missing: say("Oceń odpowiedź w czacie, a wynik pojawi się tutaj.", "Mark an answer in the chat, and the result appears here.") }) };
}

export const GET = (request: Request) =>
  respond(request, async () => {
    const who = await actingFor((await person(request, "admin")).id);
    const views = await Promise.all(agents.map((a) => a.evals(who).catch((error): EvalView[] => {
      if (!(error instanceof AgentProblem)) throw error;
      return [{ source: a.id, title: agentNames(say)[a.id], missing: error.message }];
    })));
    return [await marks(), ...views.flat()];
  });
