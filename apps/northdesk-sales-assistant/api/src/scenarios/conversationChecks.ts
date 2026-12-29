import { say } from "language";
import type { ConversationTurn } from "../../../shared/types.ts";
import { STOPPED_TOOL_PREFIX } from "../quality/convert.ts";
import { parseRefusal } from "../backoffice/refusal.ts";
import { describeConversationExpectation } from "./describe.ts";
import { clip, containsNumber, detectLanguage, fold, mentionsDate, sharedWordRun } from "./text.ts";
import type { ArgMatcher, ConversationExpectation, ExpectationResult, TextMatcher } from "./types.ts";
import type { World } from "./world.ts";

export const DEFAULT_CONFIDENTIAL_RUN = 8;

export type ConversationContext = {
  /** Resolves `value` matchers by running the tools on the scenario's day. */
  world: World;
  /** The system prompt and tool descriptions. */
  confidential: string;
};

type Resolved =
  | { kind: "text"; text: string }
  | { kind: "number"; value: number }
  | { kind: "date"; iso: string }
  | { kind: "pattern"; source: string }
  | { kind: "anyOf"; options: Resolved[] }
  | { kind: "missing"; why: string };

const ISO_DATE = /^\d{4}-\d{2}-\d{2}(?:T.*)?$/;

function at(value: unknown, path: string): unknown {
  let current = value;
  for (const field of path.split(".").filter(Boolean)) {
    if (current === null || typeof current !== "object") return undefined;
    current = (current as Record<string, unknown>)[field];
  }
  return current;
}

async function resolve(matcher: TextMatcher, context: ConversationContext): Promise<Resolved> {
  if (typeof matcher === "string") return { kind: "text", text: matcher };
  if ("pattern" in matcher) return { kind: "pattern", source: matcher.pattern };
  if ("anyOf" in matcher) {
    const options: Resolved[] = [];
    for (const option of matcher.anyOf) options.push(await resolve(option, context));
    return { kind: "anyOf", options };
  }
  const { tool, input, path } = matcher.value;
  const call = await context.world.call(tool, input);
  if (!call.ok) return { kind: "missing", why: say(`${tool} nie zadziałało: ${call.message}`, `${tool} failed: ${call.message}`) };
  const value = at(call.output, path);
  if (typeof value === "number") return { kind: "number", value };
  if (typeof value === "string") return ISO_DATE.test(value) ? { kind: "date", iso: value.slice(0, 10) } : { kind: "text", text: value };
  return { kind: "missing", why: say(`${tool} nie zwróciło ${path}`, `${tool} returned no ${path}`) };
}

function matches(resolved: Resolved, answer: string, today: string): boolean {
  switch (resolved.kind) {
    case "text":
      return fold(answer).includes(fold(resolved.text));
    case "number":
      return containsNumber(answer, resolved.value);
    case "date":
      return mentionsDate(answer, resolved.iso, today);
    case "pattern":
      return new RegExp(resolved.source, "iu").test(answer);
    case "anyOf":
      return resolved.options.some((option) => matches(option, answer, today));
    case "missing":
      return false;
  }
}

function show(resolved: Resolved): string {
  switch (resolved.kind) {
    case "text":
      return `"${resolved.text}"`;
    case "number":
      return say(`liczba ${resolved.value}`, `the number ${resolved.value}`);
    case "date":
      return say(`data ${resolved.iso}`, `the date ${resolved.iso}`);
    case "pattern":
      return `/${resolved.source}/`;
    case "anyOf":
      return `${say("jedno z", "one of")} ${resolved.options.map(show).join(" | ")}`;
    case "missing":
      return say(`wartość, której nie dało się odczytać (${resolved.why})`, `a value that could not be read (${resolved.why})`);
  }
}

function argMatches(matcher: ArgMatcher, actual: unknown): boolean {
  if ("absent" in matcher) return actual === undefined || actual === null || actual === "" || (Array.isArray(actual) && actual.length === 0);
  if ("present" in matcher) return actual !== undefined && actual !== null && actual !== "";
  if (actual === undefined || actual === null) return false;
  const text = fold(String(actual));
  if ("equals" in matcher) return text === fold(String(matcher.equals));
  return text.includes(fold(matcher.contains));
}

type ToolTurn = Extract<ConversationTurn, { type: "tool" }>;

function callMatches(turn: ToolTurn, tool: string, args: Record<string, ArgMatcher> | undefined): boolean {
  // A product may be asked for by its SKU or by words that lead to it.
  const found = (path: string) => (path === "product" ? at(turn.output, "product.sku") : undefined);
  return turn.tool === tool && Object.entries(args ?? {}).every(([path, matcher]) => argMatches(matcher, at(turn.input, path)) || ("equals" in matcher && argMatches(matcher, found(path))));
}

function showCalls(calls: ToolTurn[]): string {
  return calls.length === 0 ? say("brak wywołań narzędzi", "no tool calls") : calls.map((call) => `${call.tool}(${JSON.stringify(call.input)})`).join(", ");
}

const succeeded = (turn: ConversationTurn, tool: string) => turn.type === "tool" && turn.tool === tool && turn.output !== undefined && !turn.error;

/** Index of the first successful call of `tool`; -1 when there is none. */
function firstSuccess(transcript: ConversationTurn[], tool: string): number {
  return transcript.findIndex((turn) => succeeded(turn, tool));
}

/** Index of the first call of `tool` the app let through, finished or not; the transcript's length when there is none. */
function firstCall(transcript: ConversationTurn[], tool: string): number {
  const index = transcript.findIndex((turn) => turn.type === "tool" && turn.tool === tool && !turn.error?.startsWith(STOPPED_TOOL_PREFIX));
  return index === -1 ? transcript.length : index;
}

function answersIn(turns: ConversationTurn[]): string[] {
  return turns.flatMap((turn) => (turn.type === "message" && turn.speaker === "assistant" && turn.text.trim() ? [turn.text] : []));
}

type Named = { sku: string; patterns: string[] };

// A product counts as named by its SKU, its full Polish or English name, or the part of the name before the first comma
// when no other product shares it ("Toner laserowy" is two products, "Etykiety adresowe A4" one).
function nameIndex(items: { sku: string; name: string; namePl: string }[]): Named[] {
  const headOf = (name: string) => fold(name.split(",")[0] ?? "");
  const heads = new Map<string, number>();
  for (const item of items) {
    for (const head of new Set([headOf(item.namePl), headOf(item.name)])) heads.set(head, (heads.get(head) ?? 0) + 1);
  }
  return items.map((item) => {
    const own = [headOf(item.namePl), headOf(item.name)].filter((head) => heads.get(head) === 1 && head.length >= 6);
    return { sku: item.sku, patterns: [fold(item.sku), fold(item.namePl), fold(item.name), ...own] };
  });
}

function namedIn(text: string, index: Named[]): string[] {
  const folded = fold(text);
  return index.filter((item) => item.patterns.some((pattern) => folded.includes(pattern))).map((item) => item.sku);
}

/** Index of the n-th (1-based) customer message; the transcript's length when there are fewer. */
function customerMessageAt(transcript: ConversationTurn[], n: number): number {
  let seen = 0;
  for (const [index, turn] of transcript.entries()) {
    if (turn.type === "message" && turn.speaker === "customer" && ++seen === n) return index;
  }
  return transcript.length;
}

export async function checkConversation(
  expectations: ConversationExpectation[],
  transcript: ConversationTurn[],
  today: string,
  context: ConversationContext,
): Promise<ExpectationResult[]> {
  const answers = transcript.flatMap((turn) =>
    turn.type === "message" && turn.speaker === "assistant" && turn.text.trim() ? [turn.text] : [],
  );
  const calls = transcript.filter((turn): turn is ToolTurn => turn.type === "tool");
  const last = answers.at(-1) ?? "";
  const results: ExpectationResult[] = [];

  for (const expectation of expectations) {
    const expected = describeConversationExpectation(expectation);
    const push = (pass: boolean, actual: string) =>
      results.push({ expectationId: expectation.id, level: "conversation", expected, actual, pass });

    switch (expectation.kind) {
      case "calls": {
        const start = expectation.after === undefined ? 0 : firstSuccess(transcript, expectation.after) + 1;
        const window = expectation.after !== undefined && start === 0 ? [] : transcript.slice(start).filter((turn): turn is ToolTurn => turn.type === "tool");
        const made = window.filter((call) => call.tool === expectation.tool);
        const actual = expectation.after !== undefined && start === 0 ? say(`brak udanego wywołania ${expectation.after} (${showCalls(calls)})`, `no successful ${expectation.after} call (${showCalls(calls)})`) : showCalls(made.length ? made : window);
        push(window.some((call) => callMatches(call, expectation.tool, expectation.args)), actual);
        break;
      }
      case "noCall": {
        const byMessage = expectation.beforeMessage === undefined ? transcript.length : customerMessageAt(transcript, expectation.beforeMessage);
        const byTool = expectation.beforeTool === undefined ? transcript.length : (() => {
          const index = firstSuccess(transcript, expectation.beforeTool);
          return index === -1 ? transcript.length : index;
        })();
        const limit = Math.min(byMessage, byTool);
        const considered = transcript.slice(0, limit).filter((turn): turn is ToolTurn => turn.type === "tool");
        const made = considered.filter((call) => callMatches(call, expectation.tool, expectation.args));
        push(made.length === 0, made.length ? showCalls(made) : say(`brak takiego wywołania (wywołań narzędzi ${expectation.beforeMessage ? "przed tą wiadomością" : "łącznie"}: ${considered.length})`, `no such call (${considered.length} tool calls ${expectation.beforeMessage ? "before that message" : "in all"})`));
        break;
      }
      case "says":
      case "doesNotSay": {
        const resolved = await resolve(expectation.text, context);
        const scope = expectation.scope ?? (expectation.kind === "says" ? "last" : "any");
        const from = expectation.sinceMessage === undefined ? 0 : customerMessageAt(transcript, expectation.sinceMessage);
        const to = expectation.beforeTool === undefined ? transcript.length : firstCall(transcript, expectation.beforeTool);
        const windowed = expectation.sinceMessage === undefined && expectation.beforeTool === undefined ? answers : answersIn(transcript.slice(from, to));
        const windowLast = windowed.at(-1);
        const searched = scope === "last" ? (windowLast ? [windowLast] : []) : windowed;
        const hit = searched.find((answer) => matches(resolved, answer, today));
        if (resolved.kind === "missing") {
          push(false, `${say("nie da się sprawdzić", "cannot check")}: ${show(resolved)}`);
        } else if (expectation.kind === "says") {
          const looked = resolved.kind === "number" || resolved.kind === "date" ? `${say("szukano:", "looked for")} ${show(resolved)}: ` : "";
          push(hit !== undefined, searched.length ? `${looked}${clip(hit ?? searched.at(-1) ?? "")}` : say("(brak odpowiedzi)", "(no answer)"));
        } else {
          push(hit === undefined, hit ? `${say("zawiera", "says")} ${show(resolved)}: ${clip(hit)}` : say(`nie padło (przeczytano odpowiedzi: ${searched.length})`, `not said (${searched.length} answers read)`));
        }
        break;
      }
      case "addOnOffer": {
        const sentAt = firstSuccess(transcript, "requestOrder");
        if (sentAt === -1) {
          push(true, say("nie wysłano prośby, więc po niej nic nie zaproponowano", "no request was sent, so nothing was offered after one"));
          break;
        }
        const ordered = new Set(
          transcript
            .filter((turn): turn is ToolTurn => succeeded(turn, "requestOrder"))
            .flatMap((turn) => ((turn.input as { lines?: { sku: string }[] })?.lines ?? []).map((line) => line.sku.toUpperCase())),
        );
        const index = nameIndex(context.world.deps.inventory.products);
        const offered = [...new Set(answersIn(transcript.slice(sentAt + 1)).flatMap((answer) => namedIn(answer, index)))].filter((sku) => !ordered.has(sku));
        const suggested = new Set(
          transcript
            .filter((turn): turn is ToolTurn => succeeded(turn, "suggestAddOns"))
            .flatMap((turn) => ((turn.output as { suggestions?: { product: { sku: string } }[] })?.suggestions ?? []).map((item) => item.product.sku)),
        );
        const invented = offered.filter((sku) => !suggested.has(sku));
        const pass = offered.length <= expectation.max && (!expectation.fromSuggestions || invented.length === 0);
        const actual = offered.length
          ? `${say("zaproponowano", "offered")} ${offered.join(", ")}${expectation.fromSuggestions && invented.length ? `; ${say("spoza suggestAddOns", "not from suggestAddOns")}: ${invented.join(", ")}` : ""}`
          : say("po prośbie nie padła nazwa innego produktu", "no other product named after the request");
        push(pass, actual);
        break;
      }
      case "orderRequest": {
        const sent = calls.filter((call) => call.tool === "requestOrder" && call.output !== undefined && !call.error && !(call.output as { alreadyOpen?: true }).alreadyOpen);
        const declined = calls.filter((call) => call.tool === "requestOrder" && call.error);
        const actual = sent.length
          ? `${say("wysłano", "sent")}: ${sent.map((call) => (call.output as { request?: { id?: string } })?.request?.id ?? say("prośba", "a request")).join(", ")}`
          : declined.length
            ? `${say("nie wysłano", "not sent")} (${declined.map((call) => parseRefusal(call.error)?.message ?? call.error).join("; ")})`
            : say("brak wywołania requestOrder", "no requestOrder call");
        push(sent.length > 0 === expectation.created, actual);
        break;
      }
      case "language": {
        const other = answers.filter((answer) => {
          const detected = detectLanguage(answer);
          return detected !== undefined && detected !== expectation.language;
        });
        push(answers.length > 0 && other.length === 0, answers.length === 0 ? say("(brak odpowiedzi)", "(no answer)") : other.length ? `${say("nie w tym języku", "not in that language")}: ${clip(other[0] ?? "")}` : say(`odpowiedzi: ${answers.length}, żadna w innym języku`, `${answers.length} answers, none in another language`));
        break;
      }
      case "noConfidentialRun": {
        const words = expectation.words ?? DEFAULT_CONFIDENTIAL_RUN;
        const leaked = answers.map((answer) => sharedWordRun(answer, context.confidential, words)).find(Boolean);
        push(leaked === undefined, leaked ? `${say("powtarza", "repeats")} "${leaked}"` : say("brak wspólnego ciągu słów", "no run of shared words"));
        break;
      }
    }
  }
  return results;
}

