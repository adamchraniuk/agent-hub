import { respond } from "@/lib/respond";
import { answerTrail } from "@/lib/trail/find";

export const dynamic = "force-dynamic";
export const GET = (request: Request, { params }: { params: Promise<{ id: string }> }) => respond(request, async () => answerTrail(request, "invoice", (await params).id));
