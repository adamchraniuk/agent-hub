import invoices from "./recorded/invoices.json";
import northdesk from "./recorded/northdesk.json";
import parcel from "./recorded/parcel.json";
import pc from "./recorded/pc.json";
import { shopAnswer, shopResult } from "./northdeskShop";
import writing from "./recorded/writing.json";

type Chunk = Record<string, unknown> & { type: string };
type Part = { type: string; state?: string; toolCallId?: string; text?: string; input?: { requestId?: string; proof?: string; lines?: { sku: string; quantity: number }[] }; approval?: { id: string; approved?: boolean; signature?: string } };
/** Northdesk signs its cards, and takes a decision only with the signature. */
const SIGNATURE = "signed-by-northdesk";

const ORDER = "call-order";
const NEW_PC = /nowy komputer/i;
/** A message about the last text. */
const AGAIN = /^(a teraz|popraw to|napisz to|now translate|correct it|write it)/i;
/** A text with a change of each kind: other words, only an added comma, and one that would lose an address. */
const INVITATION = {
  title: "Poprawiony tekst", result: "Zapraszamy na warsztaty ceramiczne, które odbędą się 14 stycznia o 17:00. Udział kosztuje 120 zł, a liczba miejsc jest ograniczona. Zapisy: zapisy@example.com.", notes: "Potwierdź, że godzina jest aktualna.", warnings: [],
  changes: [
    { before: "odbendą", after: "odbędą", reason: "błąd ortograficzny", blocked: "" }, { before: "", after: ",", reason: "przecinek przed „a”", blocked: "" }, { before: "ilość", after: "liczba", reason: "miejsca da się policzyć", blocked: "" },
    { before: "zapisy@example.com", after: "strona warsztatów", reason: "prostszy zapis", blocked: "Pominięta, bo zniknęłoby: e-mail „zapisy@example.com”" },
  ],
};
const BEFORE = "Zapraszamy na warsztaty ceramiczne, które odbendą się 14 stycznia o 17:00. Udział kosztuje 120 zł a ilość miejsc jest ograniczona. Zapisy: zapisy@example.com.";
const AT = ["odbendą", " a ilość", "ilość", "zapisy@example.com"].map((words) => BEFORE.indexOf(words));
type Fix = (typeof INVITATION)["changes"][number] & { left?: boolean };
/** As the writing assistant answers: the text before stands in the card, and a choice of fixes is counted again from it. */
const invitation = (left: number[] = []) => {
  const changes = INVITATION.changes.map((c, i): Fix => (left.includes(i) ? { ...c, left: true } : c));
  const result = changes.reduceRight((text, c, i) => (c.blocked || c.left ? text : text.slice(0, AT[i]) + c.after + text.slice(AT[i]! + c.before.length)), BEFORE);
  return { ...INVITATION, result, changes, source: { id: `left-${left.join("-")}`, text: BEFORE, at: AT } };
};
const SHORTER = { title: "Krótsza wersja", result: "Warsztaty ceramiczne 14 stycznia o 17:00, 120 zł, liczba miejsc ograniczona. Zapisy: zapisy@example.com.", notes: "", changes: [], warnings: [] };
const FORMAL = { title: "Oficjalna wersja", result: "Uprzejmie zapraszamy na warsztaty ceramiczne, które odbędą się 14 stycznia o godzinie 17:00. Koszt udziału wynosi 120 zł. Liczba miejsc jest ograniczona. Zgłoszenia przyjmujemy pod adresem zapisy@example.com.", notes: "", changes: [], warnings: [] };
const INVITATION_EN = { title: "Tłumaczenie na angielski", result: "Join our pottery workshop on 14 January at 17:00. Places are limited. Sign up: zapisy@example.com.", notes: "", changes: [], warnings: ["liczba „120”"] };
const say = (text: string): Chunk[] => [{ type: "start-step" }, { type: "text-start", id: "t" }, { type: "text-delta", id: "t", delta: text }, { type: "text-end", id: "t" }, { type: "finish-step" }];

/** The agents with recorded answers, so that tests need neither a model nor the real agents. */
export function startFakeAgents(port = 0) {
  /** An Invoice of the report was rejected since it was recorded. */
  const REJECTED = 63_827;
  const { key: reportKey, name: reportName } = invoices.report.find((c) => c.type === "data-artifact")!.data as { key: string; name: string };
  const { key: messageKey, name: messageName } = invoices.message.find((c) => c.type === "data-artifact")!.data as { key: string; name: string };
  const fresh = () => ({ waiting: { silent: false, things: [], matters: 0, closed: [], plots: [], counting: 0 } as { /** So many answers still say that the plots are being counted. */ counting: number; silent: boolean; things: object[]; matters: number; closed: object[]; plots: object[] }, trail: { silent: [], order: null, invoices: [] } as { silent: string[]; order: object | null; invoices: { id: string }[] }, rejected: false, message: {} as { body?: string; edited?: true; sentAt?: string }, orders: 0, aborted: 0, bodies: [] as { path: string; body: any }[], files: [] as { name: string; size: number; hash: string; person: string | null }[], begun: [] as string[], takes: invoices.about.files, runs: [] as (string | null)[], plan: "none" as "none" | "read" | "confirmed", layouts: false, plotFiles: false });
  let stats = fresh();

  const chat = (body: { messages: { role: string; parts: Part[] }[] }, signal: AbortSignal) => {
    const last = body.messages.at(-1)!;
    const text = last.role === "user" ? last.parts.map((p) => p.text ?? "").join(" ") : "";
    const answered = last.parts.find((p) => p.state === "approval-responded");
    if (answered?.approval?.approved && (answered.toolCallId === ORDER && answered.approval.signature !== SIGNATURE || /stara karta/i.test(JSON.stringify(body.messages)))) return Response.json({ error: "Ta karta straciła ważność, więc nic nie zostało wysłane." }, { status: 409 });
    const inShop = last.role === "user" ? shopAnswer(text, body.messages.length, say) : null;
    let chunks: Chunk[];
    if (inShop) chunks = inShop;
    else if (answered && answered.toolCallId !== ORDER) {
      const yes = answered.approval?.approved;
      if (yes) stats.orders++;
      chunks = [yes ? { type: "tool-output-available", toolCallId: answered.toolCallId, output: shopResult(answered.type.slice(5), answered.input!) } : { type: "tool-output-denied", toolCallId: answered.toolCallId }, ...say(yes ? "Prośba wysłana." : "Dobrze, nic nie wysyłam.")];
    } else if (answered) {
      if (answered.approval?.approved) stats.orders++;
      const said = JSON.stringify(body.messages);
      if (/wolno/i.test(said)) chunks = [];
      else chunks = [answered.approval?.approved ? { type: "tool-output-available", toolCallId: ORDER, output: northdesk.requestOrder.output } : { type: "tool-output-denied", toolCallId: ORDER }, ...say(answered.approval?.approved ? "Prośba wysłana." : "Dobrze, nic nie wysyłam.")];
    } else if (/zamawiam|i order/i.test(text)) {
      chunks = [{ type: "start-step" }, { type: "tool-input-available", toolCallId: ORDER, toolName: "requestOrder", input: northdesk.requestOrder.input }, { type: "tool-approval-request", approvalId: "approval-1", toolCallId: ORDER, signature: SIGNATURE }, { type: "finish-step" }, ...(/awaria/i.test(text) ? [{ type: "error", errorText: "The assistant could not finish this answer." }] : [])];
    } else if (/wolno/i.test(text)) chunks = [];
    else if (/awaria/i.test(text)) chunks = [{ type: "error", errorText: "The assistant could not finish this answer." }];
    else chunks = [{ type: "start-step" }, { type: "tool-input-available", toolCallId: "call-stock", toolName: "checkAvailability", input: northdesk.checkAvailability.input }, { type: "tool-output-available", toolCallId: "call-stock", output: northdesk.checkAvailability.output }, { type: "finish-step" }, ...say("Mamy ten papier na zamówienie.")];
    const said = [{ type: "start", messageId: "from-agent" }, ...chunks, { type: "finish" }].map((c) => `data: ${JSON.stringify(c)}\n\n`).join("");
    const slow = !chunks.length;
    const stream = new ReadableStream({
      start(controller) {
        const encoder = new TextEncoder();
        if (!slow) {
          controller.enqueue(encoder.encode(`${said}data: [DONE]\n\n`));
          return controller.close();
        }
        controller.enqueue(encoder.encode(`data: ${JSON.stringify({ type: "start" })}\n\n`));
        signal.addEventListener("abort", () => { stats.aborted++; }, { once: true });
      },
    });
    return new Response(stream, { headers: { "Content-Type": "text/event-stream" } });
  };

  const lines = (chunks: Chunk[]) => chunks.map((c) => `data: ${JSON.stringify(c)}\n\n`).join("");
  /** A build is changed until somebody wants a new computer, and a text only when the message has none of its own. */
  const artifactOf = ({ text, artifact, act }: { text: string; artifact?: string; act?: object }, { type, data }: Chunk): Chunk[] => {
    if (type === "data-pcBuilds") {
      const { cards, summary } = data as { cards: unknown[]; summary: string };
      return cards.length ? [{ type: "data-artifact", data: { kind: "pcBuilds", ...(!NEW_PC.test(text) && { key: artifact }), name: `Komputer: ${summary}` } }] : [];
    }
    if (type !== "data-text") return [];
    const { title, result } = data as { title: string; result: string };
    return [{ type: "data-artifact", data: { kind: "text", ...((act || AGAIN.test(text)) && { key: artifact }), name: `${title}: ${result.length > 160 ? `${result.slice(0, 160)}…` : result}` } }];
  };
  /** Answers after which the project of the plot is not the same. */
  const CHANGES: unknown[] = [parcel.zoning, parcel.layouts, parcel.change];
  const plotOf = (chunks: Chunk[]): Chunk[] => {
    const { parcelId } = chunks.find((c) => c.type === "data-parcel")!.data as { parcelId: string };
    return [{ type: "data-artifact", data: { kind: "parcel", key: parcelId, name: `Działka ${parcelId}` } }];
  };
  /** The common protocol. "wolno" never ends, "usterka" reports an error, "usterka na końcu" after the whole answer. Both kinds of answer end with the tokens used, as older agents still send them. */
  const local = (body: { text: string; artifact?: string; act?: object }, chunks: unknown, signal: AbortSignal) => {
    const all = [...(chunks as Chunk[]).flatMap((c) => [c, ...artifactOf(body, c)]), ...(CHANGES.includes(chunks) ? plotOf(chunks as Chunk[]) : [])];
    const failed = /usterka na końcu/i.test(body.text) ? [...all, { type: "error", errorText: "Model nie odpowiedział." }] : /usterka/i.test(body.text) ? [...all.slice(0, 2), { type: "error", errorText: "Model nie odpowiedział." }] : all;
    const spent = [{ model: "small", input: 100, output: 10 }, { model: "large", input: 2000, output: 300 }].map((data) => ({ type: "data-usage", data, transient: true }));
    const stream = new ReadableStream({
      start(controller) {
        const encoder = new TextEncoder();
        if (/\bwolno\b/i.test(body.text)) {
          controller.enqueue(encoder.encode(lines(all.slice(0, 2))));
          signal.addEventListener("abort", () => { stats.aborted++; }, { once: true });
          return;
        }
        controller.enqueue(encoder.encode(`${lines([...failed, ...spent])}data: [DONE]\n\n`));
        controller.close();
      },
    });
    return new Response(stream, { headers: { "Content-Type": "text/event-stream" } });
  };
  /** The build of the trial in place of the one that it was made from. */
  const taken = (last: { cards: { name: string }[] }, { name, budget, seen }: { name: string; budget: number; seen: string }) => {
    const { steps, builds } = pc.budgets.find((trial) => trial.name === name)!;
    const { total, lines, ok, verdict } = builds.find((build) => build.seen === seen)!;
    const { label } = steps.find((step) => step.budget === budget)!;
    return [{ type: "data-pcBuilds", data: { ...last, summary: `gry · do ${label} · 1440p`, chosen: name, cards: last.cards.map((card) => (card.name === name ? { ...card, total, lines, ok, verdict, budget: "zostaje reszta" } : card)) } }, ...say(`Zmienione części. **${name}**: ${total}.`)];
  };
  const pcAnswer = ({ text, last, act }: { text: string; last: { proposals?: unknown[]; cards: { name: string }[] } | null; act?: { name: string; budget: number; seen: string } }) => {
    if (act && last) return pc.budgets.some(({ name }) => name === act.name) ? taken(last, act) : pc.change;
    if (last?.proposals && !NEW_PC.test(text)) return /\?/.test(text) ? pc.question : pc.change;
    const budget = Number(/(\d+) zł/.exec(text)?.[1] ?? 0);
    return !budget ? pc.noBudget : budget < 2000 ? pc.shortage : pc.builds;
  };
  const writingAnswer = ({ text, last, act }: { text: string; last: { result: string; source?: { id: string } } | null; act?: { of: string; left: number[] } }) => {
    const card = (data: object) => [{ type: "data-text", data }, ...say("Gotowe.")];
    if (act) return act.of === last?.source?.id ? card(invitation(act.left)) : say("Ten wybór nie pasuje już do ostatniego tekstu, więc nic nie zapisałem.");
    const again = AGAIN.test(text) && last;
    if (/warsztaty|workshop/i.test(again ? last.result : text)) {
      if (!again) return card(/dawno/i.test(text) ? INVITATION : invitation());
      return card(/^(popraw|correct)/i.test(text) ? { ...INVITATION, result: last.result, changes: [], notes: "" } : /krócej|shorter/i.test(text) ? SHORTER : /oficjalnie|formal/i.test(text) ? FORMAL : INVITATION_EN);
    }
    return /popraw/i.test(text) ? writing.correct : writing.translate;
  };
  const parcelAnswer = ({ text, last, files }: { text: string; last: object | null; files?: object[] }) => {
    if (files) return parcel.show;
    if (/inną działkę/i.test(text) || (!last && !/326201_1/.test(text))) return parcel.which;
    if (/^Pokaż/.test(text)) return parcel.show;
    if (/odczytaj/i.test(text) || stats.plan === "none") { stats.plan = "read"; return parcel.zoning; }
    if (stats.plan === "read") return parcel.unconfirmed;
    if (!stats.layouts) { stats.layouts = true; return parcel.layouts; }
    return /ułóż|zaprojektuj/i.test(text) ? parcel.replace : parcel.change;
  };

  const reportNow = () => {
    const report = structuredClone(invoices.report.find((c) => c.type === "data-monthReport")!.data) as unknown as { totals: { gross: number }[] };
    if (stats.rejected) report.totals[1]!.gross -= REJECTED;
    return report;
  };
  const messageNow = () => ({ ...invoices.message.find((c) => c.type === "data-companyMessage")!.data, ...stats.message });
  const invoicesAnswer = ({ text, last, files }: { text: string; last: object | null; files?: object[] }) => {
    if (files) return invoices.files;
    if (/raport/i.test(text)) return invoices.report.map((c) => (c.type === "data-monthReport" ? { ...c, data: reportNow() } : c));
    if (/wiadomość/i.test(text)) return invoices.message.map((c) => (c.type === "data-companyMessage" ? { ...c, data: messageNow() } : c));
    return last ? invoices.sums : invoices.findings;
  };
  /** "awaria" in the name stands for a file that the agent refuses by its content. */
  const takeFile = async (request: Request) => {
    const name = new URL(request.url).searchParams.get("name")!;
    const parts: Uint8Array<ArrayBuffer>[] = [];
    await request.body!.pipeTo(new WritableStream({ write(part) { if (parts.push(new Uint8Array(part)) === 1) stats.begun.push(name); } }));
    const content = new Uint8Array(await new Blob(parts).arrayBuffer());
    if (/awaria/.test(name)) return Response.json({ error: "To nie jest plik XML, PDF ani zdjęcie JPEG, PNG lub WebP." }, { status: 415 });
    return Response.json({ id: `file-${stats.files.push({ name, size: content.length, hash: Bun.hash(content).toString(), person: request.headers.get("authorization") })}` }, { status: 201 });
  };
  /** By its key, only for a person for whom the hub works. */
  const resultOf = (request: Request) => {
    const asked = new URL(request.url).searchParams;
    if (!request.headers.get("authorization")?.startsWith("Bearer ")) return Response.json({ error: "Zaloguj się." }, { status: 401 });
    if (asked.get("key") === "broken") return Response.json({ name: "Raport", content: { company: "Nikt" } });
    if (asked.get("kind") === "companyMessage" && asked.get("key") === messageKey) return Response.json({ name: messageName, content: messageNow() });
    if (asked.get("kind") !== "monthReport" || asked.get("key") !== reportKey) return Response.json({ error: "Nie ma takiej firmy w Twoim biurze." }, { status: 404 });
    return Response.json({ name: reportName, content: reportNow() });
  };

  /** The part of a trail that a test gave to this agent with `/trail`. */
  const trailPart = (agent: "northdesk" | "invoices", asked: URLSearchParams) => {
    const { silent, order, invoices } = stats.trail;
    if (silent.includes(agent)) return Response.json({ error: "Awaria" }, { status: 500 });
    const id = (order as { id: string } | null)?.id ?? null;
    const has = asked.get("id") ?? asked.get("order") ? (asked.get("id") ?? asked.get("order")) === id : invoices.some((one) => one.id === asked.get("invoice"));
    if (!has || (agent === "invoices" && !invoices.length)) return Response.json({ error: "Nie ma tego." }, { status: 404 });
    return Response.json(agent === "northdesk" ? order : { order: id, invoices });
  };

  /** Closes a thing that waits, or opens a closed one again. */
  function settle(id: string, fine: string | null): Response {
    const { things, closed } = stats.waiting;
    const from = (fine === null ? closed : things) as { id: string }[];
    const thing = from.find((one) => one.id === id);
    if (!thing) return Response.json({ error: "Tej uwagi już nie ma. Dane faktur się zmieniły." }, { status: 404 });
    from.splice(from.indexOf(thing), 1);
    (fine === null ? things : closed).push(thing);
    return Response.json({});
  }

  const server = Bun.serve({
    port, hostname: "127.0.0.1", idleTimeout: 0,
    async fetch(request) {
      const { pathname, searchParams } = new URL(request.url);
      if (pathname === "/invoices/api/agent/files" || pathname === "/parcel/api/agent/files") return takeFile(request);
      const body = request.method === "GET" ? null : await request.json().catch(() => null);
      if (body) {
        stats.bodies.push({ path: pathname, body });
        stats.runs.push(request.headers.get("x-hub-run"));
      }
      const settled = /^\/invoices\/api\/agent\/waiting\/(.+)$/.exec(pathname)?.[1];
      if (settled && body) return settle(decodeURIComponent(settled), body.fine);
      switch (pathname) {
        case "/stats": return Response.json(stats);
        case "/trail": Object.assign(stats.trail, body); return Response.json({});
        case "/waiting": Object.assign(stats.waiting, body); return Response.json({});
        case "/invoices/api/agent/waiting": return stats.waiting.silent ? new Promise<Response>(() => {}) : Response.json({ things: stats.waiting.things, matters: stats.waiting.matters });
        case "/parcel/api/agent/waiting": return stats.waiting.counting-- > 0 ? Response.json({ things: [], counting: true }) : Response.json({ things: stats.waiting.plots, matters: stats.waiting.plots.length });
        case "/northdesk/api/agent/order": return trailPart("northdesk", searchParams);
        case "/invoices/api/agent/trail": return trailPart("invoices", searchParams);
        case "/reset": stats = fresh(); return Response.json({});
        case "/northdesk/api/config": return Response.json({ chatAvailable: true, acceptsSkills: true });
        case "/northdesk/api/chat": return chat(body, request.signal);
        case "/northdesk/api/flow": return Response.json({ width: 600, height: 200, groups: [{ id: "server", label: "Server", x: 20, y: 20, width: 560, height: 160 }], presets: [], nodes: [{ id: "agentLoop", label: "Agent loop", kind: "agent", x: 150, y: 100, what: "Loop", code: [] }, { id: "checkAvailability", label: "checkAvailability", kind: "tool", x: 400, y: 100, what: "Stock", code: ["api/src/tools.ts#L10"], needsApproval: true }], edges: [{ from: "agentLoop", to: "checkAvailability", label: "call" }] });
        case "/northdesk/api/quality/conversations": return Response.json({ items: request.url.includes("source=sample") ? [{ id: "SC-1", title: "Papier na koniec roku", startedAt: "2026-12-17T10:00:00Z", source: "sample" }] : [], next: null });
        case "/northdesk/api/scenarios/batches": return Response.json([{ id: "B-1", createdAt: "2026-12-28T10:00:00Z", status: "finished", runs: 10, passed: 9, isBaseline: true, meta: { model: "test", promptHash: "p", toolsHash: "t" } }]);
        case "/northdesk/api/quality/agreement": return Response.json([]);
        case "/pc/api/agent": return Response.json({ ...pc.about, skills: true });
        case "/pc/api/agent/budgets": return Response.json(pc.budgets.find(({ name }) => name === body.name));
        case "/pc/api/state": return !request.headers.get("authorization") ? Response.json({ error: "Zaloguj się." }, { status: 401 }) : Response.json({ quality: pc.quality });
        case "/pc/api/agent/chat": return local(body, pcAnswer(body), request.signal);
        // This one stands for an agent from before the skills.
        case "/parcel/api/agent": return Response.json({ ...parcel.about, ...(stats.plotFiles && { files: { kinds: invoices.about.files.kinds.slice(0, 1), atOnce: 3 } }) });
        case "/parcel/files": stats.plotFiles = true; return Response.json({});
        case "/parcel/api/agent/chat": return local(body, parcelAnswer(body), request.signal);
        case "/parcel/confirm": stats.plan = "confirmed"; return Response.json({});
        case "/parcel/": case "/": return new Response(Bun.file(new URL(searchParams.get("embed") === "app" ? "./plots.html" : "./editor.html", import.meta.url)));
        case "/writing/api/agent": return Response.json({ ...writing.about, skills: true, acts: true });
        case "/writing/api/agent/chat": return local(body, writingAnswer(body), request.signal);
        case "/invoices/api/agent": return Response.json({ ...invoices.about, files: stats.takes });
        case "/invoices/large": stats.takes = { ...stats.takes, kinds: stats.takes.kinds.map((kind) => ({ ...kind, maxBytes: 20_000_000 })) }; return Response.json({});
        case "/invoices/api/agent/chat": return local(body, invoicesAnswer(body), request.signal);
        case "/invoices/api/agent/artifact": return resultOf(request);
        case "/invoices/reject": stats.rejected = true; return Response.json({});
        case "/invoices/edit": Object.assign(stats.message, { body: body.body, edited: true }); return Response.json({});
        case "/invoices/send": stats.message.sentAt ??= "2026-12-30T11:00:00.000Z"; return Response.json({});
        case "/invoices/": return new Response(Bun.file(new URL("./invoices.html", import.meta.url)));
        default: return pathname.startsWith("/northdesk/api/flow/conversations/CH-") ? Response.json({ conversation: { turns: [] }, steps: [{ title: "Tool", hops: [{ from: "agentLoop", to: "checkAvailability" }] }] }) : Response.json({ error: "Nie ma takiego adresu." }, { status: 404 });
      }
    },
  });
  const base = `http://127.0.0.1:${server.port}`;
  return { base, urls: { NORTHDESK_URL: `${base}/northdesk`, PC_BUILDER_URL: `${base}/pc`, PARCEL_URL: `${base}/parcel`, WRITING_URL: `${base}/writing`, INVOICES_URL: `${base}/invoices` }, stats: () => stats, reset: () => { stats = fresh(); }, stop: () => server.stop(true) };
}

if (import.meta.main) startFakeAgents(Number(process.argv[2]));
