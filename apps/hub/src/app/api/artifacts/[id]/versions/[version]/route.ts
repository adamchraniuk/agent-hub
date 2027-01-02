import { person } from "@/lib/access";
import type { ArtifactVersion, TextData } from "@/lib/contract";
import { respond } from "@/lib/respond";
import { store } from "@/lib/store/db";
import { beforeVersion } from "@/lib/textChanges";

type Params = { params: Promise<{ id: string; version: string }> };
export const GET = (request: Request, { params }: Params) => respond(request, async () => {
  const { id: owner } = await person(request, "guest");
  const { id, version } = await params;
  const number = /^\d{1,9}$/.test(version) ? Number(version) : 0;
  const found: ArtifactVersion = await store().artifacts.version(id, number, owner);
  const { kind, conversationId } = await store().artifacts.whole(id, number, owner);
  if (kind !== "text") return found;
  const { source } = found.content as TextData;
  if (source) return { ...found, before: { text: source.text, exact: true } };
  const own = conversationId && (await store().ownerOf(conversationId)) === owner;
  return { ...found, before: beforeVersion((own && await store().messages(conversationId)) || [], id, number) };
});
