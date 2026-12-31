import { setTimeout as pause } from "node:timers/promises";
import { Inject, Injectable } from "@nestjs/common";
import { type ModelCall, ModelFailure, ProviderFailure } from "agent-models";
import { PlaceRefused } from "agent-models/places";
import { createUIMessageStream, generateId, type InferUIMessageChunk, type UIMessage, type UIMessageStreamWriter } from "ai";
import { type Language, localeOf, say, spoken } from "language";
import { inLanguage } from "language/server";
import { asUsage } from "model-usage";
import { formatsIn } from "../../../shared/formats.ts";
import { type CompanyMessage, type Import, type InvoicesCard, type Made, type MadeKind, type MonthReport, TAKES } from "../../../shared/types.ts";
import { places } from "../core/places.ts";
import { polishDay } from "../core/polishDay.ts";
import type { Settings } from "../core/settings.ts";
import { type Clock, CLOCK, MODEL, SETTINGS } from "../core/tokens.ts";
import { ContentsService, type Passage } from "../contents/contents.service.ts";
import { FindingsService } from "../findings/findings.service.ts";
import { ImportsService } from "../imports/imports.service.ts";
import type { Asking } from "../imports/source.ts";
import { type Times, TIMES } from "../imports/worker.ts";
import { InvoicesService } from "../invoices/invoices.service.ts";
import { composeLetter } from "../messages/compose.ts";
import { type Earlier, fromCard, fromDraft, keyOnCard } from "../messages/earlier.ts";
import type { Matters } from "../messages/letter.ts";
import { MessagesService } from "../messages/messages.service.ts";
import { OfficeMoved, OfficeService } from "../office/office.service.ts";
import { ReportsService } from "../reports/reports.service.ts";
import { ANSWERS, type Books, unknownCompany } from "./answers.ts";
import { cardOf, claimOfAbsence, type Found, leakedWord, type Quoted, sourcesOf, strangeAnswer, tellPassages, writeFromPassages } from "./contents.ts";
import { type AboutFiles, aboutFiles, fileId, importsOf, isAtWork, narrowed } from "./files.ts";
import { liveGraph } from "./graph.ts";
import { strangeClaim, strangeNumber } from "./guard.ts";
import { known, NO_FILTERS, type Question, question, readQuestion } from "./question.ts";
import type { ChatRequest } from "./schema.ts";
import { Sheet } from "./sheet.ts";
import { answerLanguage, strangeSentence } from "./textLanguage.ts";
import { unbroken, writeAnswer } from "./write.ts";

/** Next.js gives up on an answer without a sign of life after 30 seconds, and a model or the queue for it may take longer. */
const SIGN_OF_LIFE_MS = 10_000;
const LOOK_MS = 300;

interface Step {
  title: string;
  detail: string;
  /** Ids of the boxes of the graph in the order in which the data visits them. */
  path: string[];
  ms: number | null;
  tone?: "error" | "denied";
  /** Why the words of the program stand in place of the model's, as "kind" or "kind: what was wrong". Only for measurements: no screen shows it. */
  reason?: string;
}
export type ChatMessage = UIMessage<never, { status: { text: string }; step: Step; invoices: InvoicesCard; monthReport: MonthReport; companyMessage: CompanyMessage; artifact: Omit<Made, "content"> }>;

/** How an answer reaches the person, and how a model is asked. */
interface Telling {
  status: (words: string) => void;
  step: (title: string, detail: string, path: string[], started?: number, instead?: Pick<Step, "tone" | "reason">) => void;
  keep: (made: Made) => void;
  show: (card: Omit<InvoicesCard, "asked">, asked: Question) => void;
  tell: (words: string) => void;
  asking: <T>(purpose: string, ask: () => Promise<{ value: T }>) => Promise<T>;
}

const EVERYTHING: Question = { ...NO_FILTERS, wants: "findings" };
const noModel = () => say(
  "Do rozmowy potrzebny jest model językowy, a żaden nie jest ustawiony. Ustaw MODEL w pliku .env, na przykład claude-code:haiku, i uruchom aplikację ponownie. Lista faktur, import z KSeF i z XML, uwagi, raport miesiąca, gotowe wiadomości i CSV działają bez niego.",
  "A chat needs a language model, and none is set. Set MODEL in the file .env, for example claude-code:haiku, and start the app again. The list of invoices, the import from KSeF and XML, the findings, the month report, the messages that are there and the CSV work without it.",
);

@Injectable()
export class AgentService {
  constructor(
    @Inject(MODEL) private readonly model: ModelCall | null,
    @Inject(SETTINGS) private readonly settings: Settings,
    @Inject(CLOCK) private readonly clock: Clock,
    @Inject(TIMES) private readonly times: Times,
    private readonly offices: OfficeService,
    private readonly imports: ImportsService,
    private readonly invoices: InvoicesService,
    private readonly findings: FindingsService,
    private readonly reports: ReportsService,
    private readonly messages: MessagesService,
    private readonly contents: ContentsService,
  ) {}

  private readonly results: Record<MadeKind, (owner: string, key: string) => Promise<Made>> = {
    monthReport: (owner, key) => this.reports.byKey(owner, key),
    companyMessage: (owner, key) => this.messages.one(owner, key),
  };

  /** A lasting result with the content of now. The hub asks for it when a person keeps one that they made on the screen. */
  async result(owner: string, kind: MadeKind, key: string): Promise<Pick<Made, "name" | "content">> {
    const { name, content } = await this.results[kind](owner, key);
    return { name, content };
  }

  /** What another app needs to know to talk to this agent and to draw how it works. */
  about() {
    const name = this.model ? (this.settings.model ?? "") : "";
    return { protocol: 1, id: "invoices", name: say("Faktury", "Invoices"), model: { ready: !!this.model, name, message: this.model ? "" : noModel() }, skills: true, files: TAKES, graph: liveGraph(name), example: null };
  }

  /** A file of a message. It is the same import as one from the dialog, also when the message is never sent. */
  async take(asking: Omit<Asking, "openedOn">): Promise<{ id: string }> {
    await this.offices.seedFor(asking.person.id);
    const { imports: [file], fresh } = await this.imports.add("file", asking);
    return { id: fileId(file!.id, !fresh && file!.state === "done") };
  }

  /** Waits until the files are read. The reading is the import's own, so it goes on when nobody waits for it any more. */
  private async read(seed: string, files: ChatRequest["files"], writer: UIMessageStreamWriter<ChatMessage>, signal: AbortSignal): Promise<Import[]> {
    if (!files.length) return [];
    const started = performance.now();
    const ids = importsOf(files);
    for (let said = 0, before = -1; ; ) {
      const { imports } = await this.offices.follow(seed, (owner) => this.imports.list(owner, ids));
      const left = imports.filter(isAtWork).length;
      const now = performance.now();
      if (!left || now - started >= this.times.answer) {
        writer.write({ type: "data-step", data: { title: left ? say("Nie wszystkie pliki są przeczytane", "Not all files are read") : say("Pliki przeczytane", "The files are read"), detail: `${imports.length - left} ${say("z", "of")} ${ids.length}.`, path: ["hub", "guard", "chat", "books", "store"], ms: Math.round(now - started) }, transient: true });
        return imports;
      }
      if (left !== before || now - said >= SIGN_OF_LIFE_MS) {
        writer.write({ type: "data-status", data: { text: `${say("Czytam pliki. Zostało", "Reading the files. Left")}: ${left}.` }, transient: true });
        [said, before] = [now, left];
      }
      await pause(LOOK_MS, undefined, { signal });
    }
  }

  /** One answer in a chat: what is being done, the card and the text. */
  turn(owner: string, { text, files, last, artifact, skills }: ChatRequest, signal: AbortSignal): ReadableStream<InferUIMessageChunk<ChatMessage>> {
    return createUIMessageStream<ChatMessage>({
      onError: shown,
      execute: async ({ writer }) => {
        const seed = await this.offices.seedFor(owner);
        const imports = await this.read(seed, files, writer, signal);
        await places.forPerson(owner, () => this.answer(seed, { text, files, last, artifact, skills }, imports, writer, signal));
      },
    });
  }

  private async answer(seed: string, { text, files, last, artifact, skills }: ChatRequest, imports: Import[], writer: UIMessageStreamWriter<ChatMessage>, signal: AbortSignal): Promise<void> {
    let doing = "";
    const status = (words: string) => {
      doing = words;
      writer.write({ type: "data-status", data: { text: words }, transient: true });
    };
    const step = (title: string, detail: string, path: string[], started?: number, instead?: Pick<Step, "tone" | "reason">) =>
      writer.write({ type: "data-step", data: { title, detail, path, ms: started === undefined ? null : Math.round(performance.now() - started), ...instead }, transient: true });
    const show = (card: Omit<InvoicesCard, "asked">, asked: Question) => writer.write({ type: "data-invoices", data: { ...card, asked } });
    const keep = ({ kind, key, name, content }: Made) => {
      writer.write({ type: `data-${kind}`, data: content as MonthReport & CompanyMessage });
      writer.write({ type: "data-artifact", data: { kind, key, name } });
    };
    const tell = (words: string) => {
      const id = generateId();
      writer.write({ type: "text-start", id });
      writer.write({ type: "text-delta", id, delta: words });
      writer.write({ type: "text-end", id });
    };
    const asking = async <T>(purpose: string, ask: () => Promise<{ value: T }>): Promise<T> => (await asUsage({ purpose }, ask)).value;

    status(say("Czytam faktury Twojego biura.", "Reading the invoices of your office."));
    const alive = setInterval(() => status(doing), SIGN_OF_LIFE_MS);
    try {
      let started = performance.now();
      const books = await this.books(seed, signal);
      step(say("Dane biura", "Data of the office"), `${say("Faktury", "Invoices")}: ${books.invoices.length}, ${say("uwagi", "findings")}: ${books.findings.length}.`, ["hub", "guard", "chat", "books", "store"], started);
      const { model } = this;
      const sent = files.length ? this.tellOfFiles(aboutFiles(files, imports, books), text, { show, tell }) : null;
      if (!text) return;
      if (!model) {
        if (sent) throw new NoModel(noModel());
        show((await ANSWERS.findings(EVERYTHING, books)).card!(), EVERYTHING);
        throw new NoModel(noModel());
      }

      status(say("Sprawdzam, o co pytasz.", "Checking what you ask about."));
      started = performance.now();
      const { data: previous = null } = question.nullable().safeParse(last?.asked ? { ...NO_FILTERS, ...last.asked } : null);
      const { files: about, ...understood } = await asking("question", () => readQuestion(model, text, { today: polishDay(this.clock()), companies: books.office.companies, months: books.office.months, invoices: books.invoices, previous, sent: sent && sent.invoices.map(({ number }) => number).filter(Boolean) }, signal));
      const asked = known(understood, { companies: books.office.companies, invoices: books.invoices }, text);
      step(say("Model rozumie pytanie", "The model understands the question"), `${asked.wants}${[asked.company, asked.month, asked.by].filter(Boolean).map((one) => ` · ${one}`).join("")}`, ["chat", "readQuestion", "model"], started);

      started = performance.now();
      if (sent && (about === "done" || (about === "about" && !sent.invoices.length))) return;
      const { these, note } = sent && about === "about" ? narrowed(asked.wants, books, sent.invoices) : {};
      if (note) tell(inLanguage(answerLanguage(text), note));
      const answer = asked.company === "unknown" && asked.wants !== "tax" && asked.wants !== "other" ? unknownCompany(books) : await ANSWERS[asked.wants](asked, these ?? books);
      const title = these && say("Faktury z wysłanych plików", "Invoices from the sent files");
      const makeCard = answer.card && (() => ({ ...answer.card!(), ...(title && { title }) }));
      const found = answer.found && { ...answer.found, ...(title && { title }) };
      const card = found ? undefined : makeCard?.();
      const language = answerLanguage(text);
      const sheet = new Sheet(language);
      const facts = inLanguage(language, () => `${these ? `${say("Tylko faktury z wysłanych plików.", "Only the invoices from the sent files.")}\n` : ""}${answer.tell(sheet)}`);
      step(say("Program liczy i szuka", "The program counts and searches"), card ? `${card.title}. ${card.label}.` : answer.made ? `${answer.made.name}.` : answer.letter ? `${say("Sprawy do wiadomości", "Matters for the message")}: ${answer.letter.findings.length}.` : found ? `${say("Fragmenty dokumentów", "Passages of documents")}: ${found.given.length}.` : say("To pytanie nie sięga do danych.", "This question does not reach the data."), found ? ["chat", "answers", "search", "store"] : ["chat", "answers", ...(card || answer.made || answer.letter ? ["books"] : [])], started);
      if (card) show(card, asked);
      if (answer.made) keep(answer.made);
      if (answer.letter) return await this.writeMessage(answer.letter, facts, { seed, text, last, artifact, skills, asked, language, signal }, { status, step, keep, show, tell, asking });
      if (found) return await this.answerFrom(found, facts, makeCard!, books, { text, skills, asked, language, signal }, { status, step, keep, show, tell, asking });
      if (answer.fixed) return tell(facts);
      const warning = answer.warn && inLanguage(language, () => answer.warn!(sheet));
      const withWarning = (words: string) => tell([words, warning].filter(Boolean).join("\n"));

      status(say("Układam odpowiedź.", "Putting the answer into words."));
      started = performance.now();
      let words: string;
      try {
        words = (await asking("answer", () => writeAnswer(model, text, facts, language, skills, signal))).answer.trim();
      } catch (error) {
        if (signal.aborted || !(error instanceof ModelFailure || error instanceof ProviderFailure)) throw error;
        step(say("Model nie ułożył odpowiedzi", "The model wrote no answer"), say("Pokazuję odpowiedź z programu.", "The answer of the program is shown."), ["chat", "writeAnswer", "model"], started, unanswered(error));
        return withWarning(facts);
      }
      step(say("Model układa odpowiedź", "The model writes the answer"), say("Dostał tylko gotowe fakty.", "It got only ready facts."), ["chat", "writeAnswer", "model"], started);
      const reason = refusalOfAnswer(words, sheet, facts);
      if (reason === null) {
        step(say("Liczby się zgadzają", "The numbers agree"), say("Każda liczba w odpowiedzi jest w faktach.", "Each number in the answer is in the facts."), ["writeAnswer", "check", "chat"]);
        return withWarning(unbroken(words));
      }
      step(say("Odpowiedź modelu odrzucona", "The model's answer is refused"), say("Miała coś, czego nie ma w faktach. Pokazuję odpowiedź z programu.", "It had something that is not in the facts. The answer of the program is shown."), ["writeAnswer", "check", "chat"], undefined, { tone: "denied", reason });
      withWarning(facts);
    } finally {
      clearInterval(alive);
    }
  }

  private tellOfFiles(sent: AboutFiles, text: string, { show, tell }: Pick<Telling, "show" | "tell">): AboutFiles {
    show(sent.card(), sent.asked);
    const said = () => sent.tell(new Sheet(spoken()));
    tell(text ? inLanguage(answerLanguage(text), said) : said());
    return sent;
  }

  /** The card comes last here, because only then it is known on which Invoices the answer rests. */
  private async answerFrom(found: Found, nothing: string, nothingCard: () => Omit<InvoicesCard, "asked">, { office }: Books, { text, skills, asked, language, signal }: Pick<ChatRequest, "text" | "skills"> & { asked: Question; language: Language; signal: AbortSignal }, { status, step, show, tell, asking }: Telling): Promise<void> {
    const companyOf = ({ companyId }: { companyId: string }) => office.companies.find(({ id }) => id === companyId)?.name ?? "";
    const { given } = found;
    const showPassages = () => {
      show(cardOf(given, found), asked);
      tell(inLanguage(language, () => tellPassages(given)));
    };
    status(say("Czytam znalezione fragmenty.", "Reading the passages that were found."));
    const started = performance.now();
    let said: Quoted;
    try {
      said = await asking("contents", () => inLanguage(language, () => writeFromPassages(this.model!, text, given, companyOf, language, skills, signal)));
    } catch (error) {
      if (signal.aborted || !(error instanceof ModelFailure || error instanceof ProviderFailure)) throw error;
      step(say("Model nie ułożył odpowiedzi", "The model wrote no answer"), say("Pokazuję same fragmenty.", "The passages themselves are shown."), ["chat", "writeAnswer", "model"], started, unanswered(error));
      return showPassages();
    }
    step(say("Model odpowiada z fragmentów", "The model answers from the passages"), said.used.length ? `${say("Użyte fragmenty", "Passages used")}: ${said.used.length}.` : say("Żaden nie odpowiada na pytanie.", "None of them answers the question."), ["chat", "writeAnswer", "model"], started);
    if (!said.used.length) {
      show(nothingCard(), asked);
      return tell(nothing);
    }
    const words = said.answer.trim();
    const strange = inLanguage(language, () => strangeAnswer(said, given, companyOf, new Sheet(language)));
    const absent = claimOfAbsence(words);
    const foreign = strangeSentence(words, language, given.flatMap(({ invoice }) => [invoice.partner, companyOf(invoice)]));
    const leaked = leakedWord(words, language);
    const reason = !words ? "empty" : strange !== null ? `not in the passages: ${strange}` : absent !== null ? `claim of absence: ${absent}` : foreign !== null ? `another language: ${foreign}` : leaked !== null ? `a word of the program: ${leaked}` : null;
    if (reason !== null) {
      step(say("Odpowiedź modelu odrzucona", "The model's answer is refused"), say("Miała coś, czego nie ma w podanych fragmentach. Pokazuję same fragmenty.", "It had something that is not in the passages that it names. The passages themselves are shown."), ["writeAnswer", "check", "chat"], undefined, { tone: "denied", reason });
      return showPassages();
    }
    step(say("Odpowiedź zgadza się z fragmentami", "The answer agrees with the passages"), say("Są w nich wszystkie jej liczby i cytaty.", "They have each of its numbers and quotes."), ["writeAnswer", "check", "chat"]);
    const used = given.filter(({ id }) => said.used.includes(id));
    show(cardOf(used, found), asked);
    tell([unbroken(words), inLanguage(language, () => sourcesOf(words, used, found))].filter(Boolean).join("\n"));
  }

  /** The saved draft goes before the card in the chat, which does not have what the person edited. */
  private async earlierLetter(seed: string, { last, artifact }: Pick<ChatRequest, "last" | "artifact">, matters: Matters, language: Language): Promise<Earlier | null> {
    const key = artifact ?? keyOnCard(last);
    const saved = key ? await this.offices.follow(seed, (owner) => this.messages.earlier(owner, key, matters.company.id)) : null;
    return inLanguage(language, () => (saved ? fromDraft(saved.message, saved.drafted, language, matters) : fromCard(last, matters)));
  }

  private async writeMessage(matters: Matters, facts: string, { seed, text, last, artifact, skills, asked, language, signal }: Pick<ChatRequest, "text" | "last" | "artifact" | "skills"> & { seed: string; asked: Question; language: Language; signal: AbortSignal }, { status, step, keep, tell, asking }: Telling): Promise<void> {
    const earlier = await this.earlierLetter(seed, { last, artifact }, matters, language);
    status(say("Piszę szkic wiadomości.", "Writing the draft of a message."));
    const started = performance.now();
    const composed = await inLanguage(language, () => composeLetter((ask) => asking("letter", ask), this.model!, { message: text, matters, earlier, sheet: new Sheet(language), language, skills, signal }));
    const { by, asks, tries, reason, error, words, letter } = composed;
    if (error) step(say("Model nie napisał szkicu", "The model wrote no draft"), by === "kept" ? say("Zostaje wcześniejsza wersja.", "The earlier version stays.") : say("Szkic jest z programu.", "The draft is written by the program."), ["chat", "writeAnswer", "model"], started, unanswered(error));
    else {
      const got = earlier ? say("Dostał sprawy, które znalazł program, i tekst wcześniejszej wersji.", "It got the matters that the program found and the words of the earlier version.") : say("Dostał tylko sprawy, które znalazł program.", "It got only the matters that the program found.");
      step(say("Model pisze szkic", "The model writes the draft"), [got, tries > 1 && say("Pierwsza próba wróciła do poprawy.", "The first try went back to be corrected.")].filter(Boolean).join(" "), ["chat", "writeAnswer", "model"], started);
      if (by === "model") step(say("Szkic się zgadza", "The draft agrees"), say("Są w nim wszystkie sprawy i żadnej obcej liczby.", "It has every matter and no strange number."), ["writeAnswer", "check", "chat"]);
      else step(say("Szkic modelu odrzucony", "The model's draft is refused"), `${say("Czegoś w nim brakowało, był za długi albo miał coś, czego nie ma w faktach.", "It lacked something, was too long or had something that is not in the facts.")} ${by === "kept" ? say("Zostaje wcześniejsza wersja.", "The earlier version stays.") : say("Szkic jest z programu.", "The draft is written by the program.")}`, ["writeAnswer", "check", "chat"], undefined, { tone: "denied", ...(reason && { reason }) });
    }

    const same = by === "kept" ? earlier?.draft : undefined;
    const { message, kept, sentAt } = same ? { message: same, kept: false, sentAt: null } : await this.offices.follow(seed, (owner) => this.messages.draft(owner, matters, language, letter, composed.drafted, asked), true);
    if (!same) step(say("Szkic zapisany", "The draft is saved"), say("Czeka na człowieka. Nikt go nie wysłał.", "It waits for a person. Nobody has sent it."), ["chat", "books", "store"]);
    keep(message);
    const from = asks === "new" ? null : earlier;
    tell(inLanguage(language, () => [
      facts,
      by !== "model" && from && `${asks === "shorter" ? say("Nie udało się jej skrócić", "I could not make it shorter") : say("Nie udało się jej zmienić", "I could not change it")}${by === "kept" ? say(", więc zostaje bez zmian.", ", so it stays as it was.") : say(", a tamta wersja nie pasuje już do spraw, które czekają. Ten szkic napisał program.", ", and that version no longer fits the matters that are waiting. The program wrote this draft.")}`,
      words && say(`Udało się ją skrócić tylko z ${words.before} do ${words.now} słów, bo każda sprawa, numer i kwota mają zostać.`, `It got shorter only from ${words.before} to ${words.now} words, because every matter, number and amount has to stay.`),
      !same && from && from.own.length > 0 && [say("Twoje zdania zostały w nim bez zmian.", "Your own sentences are in it unchanged."), from.own.some((one) => /\d/.test(one)) && say("Liczb w nich nie porównałem z fakturami.", "I have not compared the numbers in them with the invoices.")].filter(Boolean).join(" "),
      !same && from && from.dropped > 0 && say("Pominąłem Twoje zdanie o sprawie, która już nie czeka.", "I left out your sentence about a matter that is no longer waiting."),
      kept && say("Twojej poprawionej wiadomości nie zmieniłem, to jest nowy szkic.", "I have not changed the message that you edited; this is a new draft."),
      sentAt && `${say("Wcześniejsza wiadomość o tym samym okresie jest wysłana", "An earlier message about the same time was sent on")} ${formatsIn(localeOf(language)).day(polishDay(new Date(sentAt)))}.`,
      say("Przeczytaj go, popraw i wyślij w oknie faktur. Ja niczego nie wysyłam, a wysyłka jest tylko symulowana.", "Read it, edit it and send it in the invoices window. I send nothing, and the sending is only simulated."),
    ].filter(Boolean).join("\n")));
  }

  private async books(seed: string, signal: AbortSignal): Promise<Books> {
    const now = <Found>(work: (owner: string) => Promise<Found>) => this.offices.follow(seed, work);
    const passages = (find: (owner: string) => Promise<Passage[]>) => now(async (owner) => {
      await this.contents.catchUp(owner, signal);
      return find(owner);
    });
    const [office, { invoices }, { findings }] = await now(async (owner) => {
      const office = await this.offices.show(owner);
      return Promise.all([office, this.invoices.list(owner, {}), this.findings.list(owner, {})]);
    });
    return {
      office, invoices, findings, today: polishDay(this.clock()),
      open: (id) => now((owner) => this.invoices.one(owner, id)),
      search: (ids, things) => passages((owner) => this.contents.search(owner, ids, things)),
      everything: (ids) => passages((owner) => this.contents.everything(owner, ids)),
      report: (company, month) => now((owner) => this.reports.find(owner, company, month)),
      unsent: (company) => now((owner) => this.messages.unsent(owner, company)),
    };
  }
}

class NoModel extends Error {}

const unanswered = (error: Error): Pick<Step, "tone" | "reason"> => ({ tone: "error", reason: error instanceof ModelFailure ? "wrong format" : "no answer" });

function refusalOfAnswer(words: string, sheet: Sheet, facts: string): string | null {
  if (!words) return "empty";
  const number = strangeNumber(words, sheet);
  if (number !== null) return `strange number: ${number}`;
  const claim = strangeClaim(words, facts);
  if (claim !== null) return `claim: ${claim}`;
  const foreign = strangeSentence(words, sheet.language, sheet.names);
  return foreign === null ? null : `another language: ${foreign}`;
}

/** For a stream, which has already answered with 200 when an error comes. */
function shown(error: unknown): string {
  if (error instanceof NoModel || error instanceof ModelFailure || error instanceof ProviderFailure || error instanceof OfficeMoved) return error.message;
  if (error instanceof PlaceRefused) return error.reason === "person" ? say("Agent już pracuje nad Twoimi pytaniami. Poczekaj, aż skończy.", "The agent is already working on your questions. Wait until it is done.") : say("Z agenta korzysta teraz wiele osób. Spróbuj ponownie za kilka minut.", "Many people are using the agent now. Try again in a few minutes.");
  console.error("Agent:", error instanceof Error ? error.name : typeof error);
  return say("Coś poszło nie tak. Spróbuj ponownie.", "Something went wrong. Try again.");
}
