import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from "@nestjs/common";
import { say } from "language";
import { places } from "../core/places.ts";
import { CHAT_MODEL, CLOCK, type Clock } from "../core/tokens.ts";
import { CUSTOMERS, PRODUCTS } from "../data.ts";
import { buildRunMeta } from "../eval/runMeta.ts";
import type { ResolvedModel } from "../llm.ts";
import { BatchesService } from "./batches.service.ts";
import { checkTranscript, runToolChecks, runWithModel } from "./run.ts";
import type { SuggestBody, TranscriptImport } from "./schema.ts";
import type { ScenarioStore } from "./store.ts";
import { suggestExpectations } from "./suggest.ts";
import { SCENARIO_STORE } from "./tokens.ts";
import type { RunAllSummary, Scenario, ScenarioDetail, ScenarioDraft, ScenarioPatch, ScenariosConfig } from "./types.ts";
import { DEFAULT_TODAY, TOOL_NAMES } from "./world.ts";

@Injectable()
export class ScenariosService {
  constructor(
    @Inject(SCENARIO_STORE) private readonly store: ScenarioStore,
    @Inject(CHAT_MODEL) private readonly model: ResolvedModel,
    @Inject(CLOCK) private readonly now: Clock,
    private readonly batches: BatchesService,
  ) {}

  list() {
    return this.store.summaries();
  }

  create(draft: ScenarioDraft) {
    return this.store.create(draft);
  }

  async config(): Promise<ScenariosConfig> {
    return {
      ...(this.model.ok && { model: this.model.spec }),
      defaultToday: DEFAULT_TODAY,
      categories: [...new Set((await this.store.list()).map((scenario) => scenario.category))].sort(),
      tools: TOOL_NAMES,
      products: PRODUCTS.map(({ sku, namePl, name, category }) => ({ sku, namePl, name, category })),
      customers: CUSTOMERS.map(({ id, company, city }) => ({ id, company, city })),
    };
  }

  suggestExpectations({ turns, today = DEFAULT_TODAY }: SuggestBody) {
    if (!turns.some((turn) => turn.text.trim())) {
      throw new BadRequestException(
        say("Błędne żądanie: najpierw wpisz co najmniej jedną wiadomość klienta", "Invalid request: write at least one customer message first"),
      );
    }
    return suggestExpectations(turns, today);
  }

  async runAll(): Promise<RunAllSummary> {
    const counts = { pass: 0, fail: 0, none: 0 };
    const scenarios = await this.store.list();
    for (const scenario of scenarios) {
      const { status } = await this.store.addRun(await runToolChecks(scenario, this.now()));
      counts[status === "pass" || status === "fail" ? status : "none"] += 1;
    }
    return {
      mode: "tools",
      ran: scenarios.length,
      passed: counts.pass,
      failed: counts.fail,
      noChecks: counts.none,
      summaries: await this.store.summaries(),
    };
  }

  async detail(id: string): Promise<ScenarioDetail> {
    const scenario = await this.require(id);
    return { scenario, runs: await this.store.runs(scenario.id), history: await this.batches.history(scenario.id) };
  }

  async update(id: string, patch: ScenarioPatch) {
    return this.store.update((await this.require(id)).id, patch);
  }

  async remove(id: string) {
    const { id: known } = await this.require(id);
    if ((await this.store.remove(known)) === "seed") {
      throw new ConflictException(
        say(
          "Scenariusze z repozytorium nie dają się tu usunąć. Oznacz ten jako sporny i dodaj notatkę.",
          "Seed scenarios ship with the repo and cannot be deleted here. Mark it disputed with a note instead.",
        ),
      );
    }
    return { ok: true };
  }

  async runTools(id: string) {
    return this.store.addRun(await runToolChecks(await this.require(id), this.now()));
  }

  async runModel(id: string) {
    const scenario = await this.require(id);
    if (!this.model.ok) {
      throw new ServiceUnavailableException(
        say("Brak modelu czatu. Ustaw w .env CHAT_MODEL i klucz dostawcy.", "No chat model is configured. Set CHAT_MODEL and its provider key in .env."),
      );
    }
    const meta = buildRunMeta(this.model.spec, { now: this.now() });
    const run = await runWithModel(scenario, places.model(this.model.model), this.model.spec, this.now);
    return this.store.addRun({ ...run, meta: { ...meta, finishedAt: this.now().toISOString() } });
  }

  async importTranscript(id: string, { scenarioId, playedBy, turns }: TranscriptImport) {
    const scenario = await this.require(id);
    if (scenarioId && scenarioId.trim().toUpperCase() !== scenario.id) {
      throw new BadRequestException(
        say(
          `Błędne żądanie: zapis dotyczy ${scenarioId}, a nie ${scenario.id}`,
          `Invalid request: the transcript is for ${scenarioId}, not ${scenario.id}`,
        ),
      );
    }
    const meta = buildRunMeta(`transcript: ${playedBy}`, { now: this.now() });
    return this.store.addRun({ ...(await checkTranscript(scenario, turns, playedBy, this.now())), meta });
  }

  private async require(id: string): Promise<Scenario> {
    const scenario = await this.store.get(id);
    if (!scenario) throw new NotFoundException(say(`Nie znaleziono: scenariusz ${id}`, `Not found: scenario ${id}`));
    return scenario;
  }
}
