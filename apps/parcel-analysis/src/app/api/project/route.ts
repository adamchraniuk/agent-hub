import { z } from "zod";
import { projectPatch } from "@/lib/project";
import { readBody, respond } from "@/lib/server/respond";
import { patchProject, requireParcelId } from "@/lib/server/service";

const body = z.object({ id: z.string(), patch: projectPatch });

export const PUT = (request: Request) =>
  respond(request, "guest", async () => {
    const { id, patch } = await readBody(request, body);
    requireParcelId(id);
    return patchProject(id, patch);
  });
