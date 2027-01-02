import { person } from "@/lib/access";
import { respond } from "@/lib/respond";
import { store } from "@/lib/store/db";
import { ownCards } from "@/lib/waiting/cards";
import { withLater } from "@/lib/waiting/later";

export const dynamic = "force-dynamic";
export const GET = (request: Request) => respond(request, async () => {
  const { id } = await person(request, "guest");
  return { things: withLater(await ownCards(id), await store().later.of(id)) };
});
