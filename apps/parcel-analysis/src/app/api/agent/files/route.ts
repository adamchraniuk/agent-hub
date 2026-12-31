import { keepFile } from "@/lib/server/messageFiles";
import { respond } from "@/lib/server/respond";

export const POST = (request: Request) => respond(request, "agent", async () => Response.json({ id: await keepFile(request) }, { status: 201 }));
