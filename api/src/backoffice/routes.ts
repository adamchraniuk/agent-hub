import { z } from "zod";
import type { Inventory, OrderRequests } from "./types.ts";

export type BackofficeRouteDeps = { inventory: Inventory; orderRequests: OrderRequests; now?: () => Date };

const countBody = z.object({ countedOnHand: z.number().int().min(0) });
const stockRequestBody = z.object({
  sku: z.string().trim().min(1).max(40),
  reason: z.string().trim().min(1).max(300),
});
const decisionBody = z.object({ decision: z.enum(["accepted", "rejected"]) });

function error(status: number, message: string): Response {
  return Response.json({ error: message }, { status });
}

async function parse<Schema extends z.ZodType>(request: Request, schema: Schema) {
  return schema.safeParse(await request.json().catch(() => undefined));
}

/** Staff routes under /api: stock, recount requests and order requests. Undefined when the path is not one of them. */
export async function handleBackoffice(
  request: Request,
  path: string[],
  { inventory, orderRequests, now = () => new Date() }: BackofficeRouteDeps,
): Promise<Response | undefined> {
  const [resource, id, action] = path;
  const method = request.method;

  if (resource === "stock" && !id && method === "GET") return Response.json(inventory.list());

  if (resource === "stock-requests" && !id && method === "GET") return Response.json(inventory.listRequests());
  if (resource === "stock-requests" && !id && method === "POST") {
    const body = await parse(request, stockRequestBody);
    if (!body.success) return error(400, "The body must be { sku, reason }");
    if (!inventory.get(body.data.sku)) return error(404, `Not found: product ${body.data.sku}`);
    return Response.json(inventory.requestUpdate(body.data.sku, body.data.reason));
  }
  if (resource === "stock-requests" && id && action === "resolve" && method === "POST") {
    const body = await parse(request, countBody);
    if (!body.success) return error(400, "The body must be { countedOnHand } with a whole number of zero or more");
    const known = inventory.listRequests().some((item) => item.id === id.trim().toUpperCase());
    if (!known) return error(404, `Not found: stock request ${id}`);
    return Response.json(inventory.resolveRequest(id, body.data.countedOnHand));
  }

  if (resource === "order-requests" && !id && method === "GET") return Response.json(orderRequests.list());
  if (resource === "order-requests" && id && action === "decide" && method === "POST") {
    const body = await parse(request, decisionBody);
    if (!body.success) return error(400, 'The body must be { decision: "accepted" | "rejected" }');
    const result = orderRequests.decide(id, body.data.decision, now());
    if (result.ok) return Response.json(result.request);
    if (result.reason === "not_found") return error(404, `Not found: order request ${id}`);
    return error(409, `Order request ${id.trim().toUpperCase()} has already been decided`);
  }
  return undefined;
}
