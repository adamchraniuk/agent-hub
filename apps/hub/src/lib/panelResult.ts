import { say } from "language";
import { z } from "zod";
import { actingFor } from "./access";
import { agentById } from "./agents/registry";
import { AGENT_IDS, ARTIFACT_KINDS, type ArtifactCompared, type ArtifactSaved, type CardKind, cardsOf, linkTo } from "./contract";
import { BadRequest } from "./respond";
import { store } from "./store/db";

/** The browser may only point to a result. What it is comes from the agent. */
export const panelResult = z.strictObject({ agentId: z.enum(AGENT_IDS), kind: z.enum(ARTIFACT_KINDS), key: z.string().min(1).max(200) });

async function resultOf(owner: string, { agentId, kind, key }: z.infer<typeof panelResult>) {
  const { result } = agentById(agentId);
  if (!result || linkTo[kind] || !(cardsOf[agentId] as readonly CardKind[]).includes(kind)) throw new BadRequest(say("Ten agent nie ma takich wyników.", "This agent has no such results."));
  return result(kind, key, await actingFor(owner));
}

/** Keeps a result that a person made on the screen of an agent. It has no conversation. */
export async function saveFromPanel(owner: string, made: z.infer<typeof panelResult>): Promise<ArtifactSaved> {
  return store().artifacts.save({ owner, ...made, ...(await resultOf(owner, made)) });
}

/** Whether the last saved version still says what the agent says now. */
export async function compareWithKept(owner: string, made: z.infer<typeof panelResult>): Promise<ArtifactCompared> {
  return store().artifacts.compare({ owner, ...made, ...(await resultOf(owner, made)) });
}
