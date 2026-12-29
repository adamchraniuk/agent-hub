import { createTools, TOOL_APPROVAL, type ToolName } from "../api/src/agent/tools.ts";
import {
  createMemoryCustomers,
  createMemoryInventory,
  createMemoryOrderRequests,
  createMemoryOrders,
  createMemorySupply,
  inMemory,
} from "../api/src/backoffice/memory.ts";
import { createMemoryPurchasePatterns } from "../api/src/backoffice/patterns.ts";
import { parseRefusal } from "../api/src/backoffice/refusal.ts";
import { CUSTOMERS, ORDER_ARCHIVE, ORDERS, PRODUCTS, STOCK, SUBSTITUTES, SUPPLY } from "../api/src/data.ts";

const USAGE = `Usage: bun run tool <toolName> '<json input>' [<toolName> '<json input>' ...] [--today YYYY-MM-DD] [--approve]

Runs chat tools against the data files and prints each output as JSON. Several tools in one run share
the same in-memory stores, so a request sent first can be amended or cancelled next. requestOrder and
amendOrderRequest need the customer's approval in the chat; here they run only with --approve. A refusal
prints { code, message } and makes the run exit with 1. No model is called: findCompatible answers from
data/compatibility.json only, so a device the table does not know is device_unknown here, where the chat
would ask the chat model for a hint.

Examples:
  bun run tool checkAvailability '{"product":"papier A4","quantity":30}'
  bun run tool findCompatible '{"device":"Brother HL-L2350DW"}'
  bun run tool findCompatible '{"code":"TN2420","kind":"toner"}'
  bun run tool findCompatible '{"code":"24/6"}'
  bun run tool findCompatible '{"device":"Laminator A4"}'
  bun run tool identifyCustomer '{"company":"Baltic Print"}' --today 2026-12-17
  bun run tool getRecentOrders '{"customerId":"CUS-0001","proof":"piotr.sokolik@baltic-print.example.com"}'
  bun run tool suggestAddOns '{"skus":["PAP-A4-080","TON-LJ-BLK"],"customerId":"CUS-0001","proof":"piotr.sokolik@baltic-print.example.com","exclude":["ENV-BOX-M"]}' --today 2026-12-17
  bun run tool suggestAddOns '{"skus":[],"customerId":"CUS-0001","proof":"piotr.sokolik@baltic-print.example.com"}' --today 2026-12-17

proof is the e-mail address registered on the account; a tax id is refused. Request ids are random:
"$LAST" in an input stands for the id of the last request this run sent, amended or cancelled.
  bun run tool requestOrder '{"customerId":"CUS-0001","proof":"piotr.sokolik@baltic-print.example.com","lines":[{"sku":"PAP-A3-080","quantity":5}]}' \\
    amendOrderRequest '{"requestId":"$LAST","proof":"piotr.sokolik@baltic-print.example.com","lines":[{"sku":"ENV-BOX-M","quantity":2}]}' \\
    cancelOrderRequest '{"requestId":"$LAST","proof":"piotr.sokolik@baltic-print.example.com"}' --approve
  bun run tool requestOrder '{"customerId":"CUS-0000","proof":"marek.wilk@wilk-consulting.example.com","lines":[{"sku":"PAP-A3-080","quantity":2}],"relatedOrderId":"ORD-10123"}' \\
    getRecentOrders '{"customerId":"CUS-0000","proof":"marek.wilk@wilk-consulting.example.com","limit":3}' --approve`;

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

const args = process.argv.slice(2);
const approve = args.includes("--approve");
const todayAt = args.indexOf("--today");
const todayArg = todayAt >= 0 ? args[todayAt + 1] : undefined;
if (todayAt >= 0 && !/^\d{4}-\d{2}-\d{2}$/.test(todayArg ?? "")) fail("--today needs a date as YYYY-MM-DD");
const positional = args.filter((arg, index) => !arg.startsWith("--") && (todayAt < 0 || index !== todayAt + 1));
if (!positional.length || positional[0] === "help") fail(USAGE);

const tools = createTools(
  inMemory({
    inventory: createMemoryInventory(PRODUCTS, STOCK),
    customers: createMemoryCustomers(CUSTOMERS),
    orders: createMemoryOrders(ORDERS),
    patterns: createMemoryPurchasePatterns([...ORDERS, ...ORDER_ARCHIVE]),
    supply: createMemorySupply(SUPPLY, SUBSTITUTES),
    orderRequests: createMemoryOrderRequests(),
  }),
  undefined,
  todayArg ? new Date(`${todayArg}T12:00:00Z`) : new Date(),
);

// The tools' input schemas are zod schemas; `ai` and `zod` are installed in api/, out of this script's reach.
type InputSchema = { safeParse(value: unknown): { success: true; data: unknown } | { success: false; error: { message: string } } };

let refused = false;
let lastRequestId = "";
for (let index = 0; index < positional.length; index += 2) {
  const name = positional[index] ?? "";
  const json = positional[index + 1] ?? "{}";
  if (!(name in tools)) fail(`Unknown tool "${name}". Tools: ${Object.keys(tools).join(", ")}`);
  const toolName = name as ToolName;
  if (toolName in TOOL_APPROVAL && !approve) {
    fail(`${toolName} waits for the customer's approval in the chat. Add --approve to run it.`);
  }
  let input: unknown;
  try {
    input = JSON.parse(json.replaceAll("$LAST", lastRequestId));
  } catch {
    fail(`The input is not JSON: ${json}`);
  }
  const chosen = tools[toolName];
  const validation = (chosen.inputSchema as unknown as InputSchema).safeParse(input);
  if (!validation.success) fail(`Invalid input for ${toolName}: ${validation.error.message}`);

  const execute = chosen.execute as unknown as (input: unknown, options: object) => Promise<unknown>;
  if (positional.length > 2) console.log(`# ${toolName}`);
  try {
    const output = await execute(validation.data, { toolCallId: "cli", messages: [], context: {} });
    const request = (output as { request?: { id?: string } }).request;
    if (request?.id) lastRequestId = request.id;
    console.log(JSON.stringify(output, null, 2));
  } catch (error) {
    const text = error instanceof Error ? error.message : String(error);
    console.log(JSON.stringify({ refused: parseRefusal(text) ?? text }, null, 2));
    refused = true;
  }
}
if (refused) process.exit(1);
