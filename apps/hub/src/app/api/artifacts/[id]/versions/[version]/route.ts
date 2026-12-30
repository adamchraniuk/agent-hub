import { person } from "@/lib/access";
import { respond } from "@/lib/respond";
import { store } from "@/lib/store/db";

type Params = { params: Promise<{ id: string; version: string }> };
export const GET = (request: Request, { params }: Params) => respond(request, async () => {
  const { id: owner } = await person(request, "guest");
  const { id, version } = await params;
  return store().artifacts.version(id, /^\d{1,9}$/.test(version) ? Number(version) : 0, owner);
});
