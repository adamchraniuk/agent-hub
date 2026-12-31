import { say } from "language";
import { agentById, agents, statusOf } from "./agents/registry";
import { type Acting, AGENT_IDS, type FileRef, type FilesOffer } from "./contract";
import { refusalOf, takersFor } from "./files";
import { BadRequest } from "./respond";

const MAX_NAME = 255;

export async function filesOffers(who: Acting): Promise<FilesOffer[]> {
  const all = await Promise.all(agents.filter(({ takeFile }) => takeFile).map(async (agent) => ({ agentId: agent.id, files: (await statusOf(agent, who)).files })));
  return all.flatMap(({ agentId, files }) => (files ? [{ agentId, ...files }] : []));
}

/** Gives a file to the agent that takes it, as the bytes come. Nothing of it stays here. */
export async function passFile(request: Request, who: Acting): Promise<FileRef> {
  // Like the JSON of the other routes, this type forces a preflight, so another website cannot post here.
  if (request.headers.get("content-type") !== "application/octet-stream") throw new BadRequest(say("Oczekiwano pliku.", "Expected a file."));
  const asked = new URL(request.url).searchParams;
  const chosen = AGENT_IDS.find((id) => id === asked.get("agent"));
  const name = asked.get("name")?.replace(/\p{C}/gu, " ").trim().slice(-MAX_NAME);
  const length = request.headers.get("content-length");
  if (!name || !length || !request.body) throw new BadRequest(say("Oczekiwano pliku z nazwą.", "Expected a file with a name."));
  const all = await filesOffers(who);
  const offers = chosen ? all.filter(({ agentId }) => agentId === chosen) : all;
  const refusal = refusalOf(say, offers, { name, size: Number(length) });
  if (refusal) throw new BadRequest(refusal);
  const [agentId, other] = takersFor(offers, [name], {});
  if (!agentId || other) throw new BadRequest(say("Kilku agentów przyjmuje takie pliki. Odśwież stronę i wskaż, dla kogo jest ten.", "Several agents take such files. Reload the page and say whom this one is for."));
  const id = await agentById(agentId).takeFile!(name, request.body, who, request.signal);
  return { agentId, id, name };
}
