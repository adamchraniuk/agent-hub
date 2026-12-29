import { z } from "zod";
import { projectPatch } from "@/lib/project";
import { readBody, respond } from "@/lib/server/respond";
import { patchProject, requireParcelId } from "@/lib/server/service";

/** Four variants of the largest layout, each with the elements that the agent returned. */
const MAX_BODY = 3_000_000;
const body = z.object({ id: z.string(), patch: projectPatch });

export const PUT = (request: Request) =>
  respond(request, "guest", async () => {
    const { id, patch } = await readBody(request, body, MAX_BODY);
    requireParcelId(id);
    return patchProject(id, patch);
  });
