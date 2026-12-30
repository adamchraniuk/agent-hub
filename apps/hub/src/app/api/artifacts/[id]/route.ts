import { person } from "@/lib/access";
import { readBody, respond } from "@/lib/respond";
import { artifactName } from "@/lib/store/artifacts";
import { store } from "@/lib/store/db";

type Params = { params: Promise<{ id: string }> };
export const GET = (request: Request, { params }: Params) => respond(request, async () => store().artifacts.get((await params).id, (await person(request, "guest")).id));

export const PATCH = (request: Request, { params }: Params) => respond(request, async () => {
  const { id: owner } = await person(request, "guest");
  const { name } = await readBody(request, artifactName);
  await store().artifacts.rename((await params).id, name, owner);
  return {};
});

export const DELETE = (request: Request, { params }: Params) => respond(request, async () => {
  await store().artifacts.remove((await params).id, (await person(request, "guest")).id);
  return { deleted: true };
});
