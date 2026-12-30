import { Inject, Injectable } from "@nestjs/common";
import { type ModelCall, ModelFailure, ProviderFailure } from "agent-models";
import { PlaceRefused } from "agent-models/places";
import { createUIMessageStream, generateId, type InferUIMessageChunk, type UIMessage } from "ai";
import { say } from "language";
import { inLanguage } from "language/server";
import type { InvoicesCard, Made, MadeKind, MonthReport } from "../../../shared/types.ts";
import { places } from "../core/places.ts";
import { polishDay } from "../core/polishDay.ts";
import type { Settings } from "../core/settings.ts";
import { type Clock, CLOCK, MODEL, SETTINGS } from "../core/tokens.ts";
import { FindingsService } from "../findings/findings.service.ts";
import { InvoicesService } from "../invoices/invoices.service.ts";
import { OfficeService } from "../office/office.service.ts";
import { ReportsService } from "../reports/reports.service.ts";
import { ANSWERS, type Books, unknownCompany } from "./answers.ts";
import { liveGraph } from "./graph.ts";
import { strangeClaim, strangeNumber } from "./guard.ts";
import { NO_FILTERS, type Question, question, readQuestion } from "./question.ts";
import type { ChatRequest } from "./schema.ts";
import { Sheet } from "./sheet.ts";
import { answerLanguage } from "./textLanguage.ts";
import { writeAnswer } from "./write.ts";

/** Next.js gives up on an answer without a sign of life after 30 seconds, and a model or the queue for it may take longer. */
const SIGN_OF_LIFE_MS = 10_000;

interface Step {
  title: string;
  detail: string;
  /** Ids of the boxes of the graph in the order in which the data visits them. */
  path: string[];
  ms: number | null;
  tone?: "error" | "denied";
}
interface Usage { model: string; input: number; output: number }
export type ChatMessage = UIMessage<never, { status: { text: string }; step: Step; invoices: InvoicesCard; monthReport: MonthReport; artifact: Omit<Made, "content">; usage: Usage }>;

const EVERYTHING: Question = { ...NO_FILTERS, wants: "findings" };
const noModel = () => say(
  "Do rozmowy potrzebny jest model językowy, a żaden nie jest ustawiony. Ustaw MODEL w pliku .env, na przykład claude-code:haiku, i uruchom aplikację ponownie. Lista faktur, import z KSeF i z XML, uwagi, raport miesiąca i CSV działają bez niego.",
  "A chat needs a language model, and none is set. Set MODEL in the file .env, for example claude-code:haiku, and start the app again. The list of invoices, the import from KSeF and XML, the findings, the month report and the CSV work without it.",
);

@Injectable()
export class AgentService {
  constructor(
    @Inject(MODEL) private readonly model: ModelCall | null,
    @Inject(SETTINGS) private readonly settings: Settings,
    @Inject(CLOCK) private readonly clock: Clock,
    private readonly offices: OfficeService,
    private readonly invoices: InvoicesService,
    private readonly findings: FindingsService,
    private readonly reports: ReportsService,
  ) {}

  private readonly results: Record<MadeKind, (owner: string, key: string) => Promise<Made>> = {
    monthReport: (owner, key) => this.reports.byKey(owner, key),
  };

  /** A lasting result with the content of now. The hub asks for it when a person keeps one that they made on the screen. */
  async result(owner: string, kind: MadeKind, key: string): Promise<Pick<Made, "name" | "content">> {
    const { name, content } = await this.results[kind](owner, key);
    return { name, content };
  }

  /** What another app needs to know to talk to this agent and to draw how it works. */
  about() {
    const name = this.model ? (this.settings.model ?? "") : "";
    return { protocol: 1, id: "invoices", name: say("Faktury", "Invoices"), model: { ready: !!this.model, name, message: this.model ? "" : noModel() }, skills: true, graph: liveGraph(name), example: null };
  }

  /** One answer in a chat: what is being done, the card and the text. */
  turn(owner: string, { text, last, skills }: ChatRequest, signal: AbortSignal): ReadableStream<InferUIMessageChunk<ChatMessage>> {
    return createUIMessageStream<ChatMessage>({
      onError: shown,
      execute: ({ writer }) => places.forPerson(owner, async () => {
        let doing = "";
        const status = (words: string) => {
          doing = words;
          writer.write({ type: "data-status", data: { text: words }, transient: true });
        };
        const step = (title: string, detail: string, path: string[], started?: number, tone?: Step["tone"]) =>
          writer.write({ type: "data-step", data: { title, detail, path, ms: started === undefined ? null : Math.round(performance.now() - started), ...(tone && { tone }) }, transient: true });
        const show = (card: Omit<InvoicesCard, "asked">, asked: Question) => writer.write({ type: "data-invoices", data: { ...card, asked } });
        const keep = ({ content, ...artifact }: Made) => {
          writer.write({ type: `data-${artifact.kind}`, data: content as MonthReport });
          writer.write({ type: "data-artifact", data: artifact });
        };
        const tell = (words: string) => {
          const id = generateId();
          writer.write({ type: "text-start", id });
          writer.write({ type: "text-delta", id, delta: words });
          writer.write({ type: "text-end", id });
        };
        const used = { input: 0, output: 0 };
        const spend = (usage: typeof used) => {
          used.input += usage.input;
          used.output += usage.output;
        };
        const asking = async <T>(work: Promise<{ value: T; usage: typeof used }>): Promise<T> => {
          try {
            const { value, usage } = await work;
            spend(usage);
            return value;
          } catch (error) {
            if (error instanceof ModelFailure) spend(error.usage);
            throw error;
          }
        };

        status(say("Czytam faktury Twojego biura.", "Reading the invoices of your office."));
        const alive = setInterval(() => status(doing), SIGN_OF_LIFE_MS);
        try {
          let started = performance.now();
          const books = await this.books(owner);
          step(say("Dane biura", "Data of the office"), `${say("Faktury", "Invoices")}: ${books.invoices.length}, ${say("uwagi", "findings")}: ${books.findings.length}.`, ["hub", "guard", "chat", "books", "store"], started);
          if (!this.model) {
            show((await ANSWERS.findings(EVERYTHING, books)).card!(), EVERYTHING);
            throw new NoModel(noModel());
          }

          status(say("Sprawdzam, o co pytasz.", "Checking what you ask about."));
          started = performance.now();
          const { data: previous = null } = question.nullable().safeParse(last?.asked ?? null);
          const asked = this.known(await asking(readQuestion(this.model, text, { today: polishDay(this.clock()), companies: books.office.companies, months: books.office.months, invoices: books.invoices, previous }, signal)), books);
          step(say("Model rozumie pytanie", "The model understands the question"), `${asked.wants}${[asked.company, asked.month, asked.by].filter(Boolean).map((one) => ` · ${one}`).join("")}`, ["chat", "readQuestion", "model"], started);

          started = performance.now();
          const answer = asked.company === "unknown" && asked.wants !== "tax" && asked.wants !== "other" ? unknownCompany(books) : await ANSWERS[asked.wants](asked, books);
          const card = answer.card?.();
          const language = answerLanguage(text);
          const sheet = new Sheet(language);
          const facts = inLanguage(language, () => answer.tell(sheet));
          step(say("Program liczy i szuka", "The program counts and searches"), card ? `${card.title}. ${card.label}.` : answer.made ? `${answer.made.name}.` : say("To pytanie nie sięga do danych.", "This question does not reach the data."), ["chat", "answers", ...(card || answer.made ? ["books"] : [])], started);
          if (card) show(card, asked);
          if (answer.made) keep(answer.made);
          if (answer.fixed) return tell(facts);

          status(say("Układam odpowiedź.", "Putting the answer into words."));
          started = performance.now();
          let words: string;
          try {
            words = (await asking(writeAnswer(this.model, text, facts, language, skills, signal))).answer.trim();
          } catch (error) {
            if (signal.aborted || !(error instanceof ModelFailure || error instanceof ProviderFailure)) throw error;
            step(say("Model nie ułożył odpowiedzi", "The model wrote no answer"), say("Pokazuję odpowiedź z programu.", "The answer of the program is shown."), ["chat", "writeAnswer", "model"], started, "error");
            return tell(facts);
          }
          step(say("Model układa odpowiedź", "The model writes the answer"), say("Dostał tylko gotowe fakty.", "It got only ready facts."), ["chat", "writeAnswer", "model"], started);
          const strange = strangeNumber(words, sheet) ?? strangeClaim(words, facts);
          if (words && strange === null) {
            step(say("Liczby się zgadzają", "The numbers agree"), say("Każda liczba w odpowiedzi jest w faktach.", "Each number in the answer is in the facts."), ["writeAnswer", "check", "chat"]);
            return tell(words);
          }
          step(say("Odpowiedź modelu odrzucona", "The model's answer is refused"), say("Miała coś, czego nie ma w faktach. Pokazuję odpowiedź z programu.", "It had something that is not in the facts. The answer of the program is shown."), ["writeAnswer", "check", "chat"], undefined, "denied");
          tell(facts);
        } finally {
          clearInterval(alive);
          if (used.input || used.output) writer.write({ type: "data-usage", data: { model: this.settings.model ?? "", ...used }, transient: true });
        }
      }),
    });
  }

  private async books(owner: string): Promise<Books> {
    const office = await this.offices.show(owner);
    const [{ invoices }, { findings }] = await Promise.all([this.invoices.list(owner, {}), this.findings.list(owner, {})]);
    return { office, invoices, findings, open: (id) => this.invoices.one(owner, id), report: (company, month) => this.reports.find(owner, company, month), today: polishDay(this.clock()) };
  }

  /** The model may write a name in its own way. What the Office does not have is no filter, or an unknown Company. */
  private known(asked: Question, { office, invoices }: Books): Question {
    const like = (name: string, names: string[]) => names.find((one) => one === name) ?? names.find((one) => one.toLowerCase().includes(name.trim().toLowerCase()));
    return {
      ...asked,
      company: asked.company && (like(asked.company, office.companies.map(({ name }) => name)) ?? "unknown"),
      partner: asked.partner?.trim() ? (like(asked.partner, invoices.map(({ partner }) => partner)) ?? asked.partner) : null,
    };
  }
}

class NoModel extends Error {}

/** For a stream, which has already answered with 200 when an error comes. */
function shown(error: unknown): string {
  if (error instanceof NoModel || error instanceof ModelFailure || error instanceof ProviderFailure) return error.message;
  if (error instanceof PlaceRefused) return error.reason === "person" ? say("Agent już pracuje nad Twoimi pytaniami. Poczekaj, aż skończy.", "The agent is already working on your questions. Wait until it is done.") : say("Z agenta korzysta teraz wiele osób. Spróbuj ponownie za kilka minut.", "Many people are using the agent now. Try again in a few minutes.");
  console.error("Agent:", error instanceof Error ? error.name : typeof error);
  return say("Coś poszło nie tak. Spróbuj ponownie.", "Something went wrong. Try again.");
}
