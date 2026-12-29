import { Inject, Injectable, NotFoundException } from "@nestjs/common";
import { say } from "language";
import { CLOCK, type Clock } from "../core/tokens.ts";
import { classify, compareBatches } from "./compare.ts";
import type { ScenarioStore } from "./store.ts";
import { SCENARIO_STORE } from "./tokens.ts";
import type { BatchDetail, BatchSummary, ScenarioHistoryEntry } from "./types.ts";

@Injectable()
export class BatchesService {
  constructor(
    @Inject(SCENARIO_STORE) private readonly store: ScenarioStore,
    @Inject(CLOCK) private readonly now: Clock,
  ) {}

  async list(): Promise<BatchSummary[]> {
    const [baselineId, baseline, batches] = [await this.baselineId(), await this.baseline(), await this.store.listBatches()];
    return batches.map((batch) => {
      const tallies = Object.values(batch.scenarios);
      const comparison = baseline && baseline.id !== batch.id ? compareBatches(baseline, batch) : undefined;
      return {
        id: batch.id,
        createdAt: batch.createdAt,
        ...(batch.finishedAt && { finishedAt: batch.finishedAt }),
        status: batch.status,
        meta: batch.meta,
        scenarioCount: tallies.length,
        runs: tallies.reduce((sum, item) => sum + item.runs, 0),
        passed: tallies.reduce((sum, item) => sum + item.passed, 0),
        isBaseline: batch.id === baselineId,
        ...(comparison && {
          comparison: { baselineId: comparison.baselineId, changed: comparison.changed, counts: comparison.counts },
        }),
      };
    });
  }

  async detail(id: string): Promise<BatchDetail> {
    const batch = await this.require(id);
    const baseline = await this.baseline();
    return {
      batch,
      isBaseline: batch.id === (await this.baselineId()),
      baselines: await this.store.baselines(),
      ...(baseline && baseline.id !== batch.id && { comparison: compareBatches(baseline, batch) }),
    };
  }

  async setBaseline(id: string) {
    return this.store.setBaseline((await this.require(id)).id, this.now().toISOString());
  }

  /** The scenario's results in every batch it was part of, newest first, classified against the baseline in force. */
  async history(scenarioId: string): Promise<ScenarioHistoryEntry[]> {
    const baselineId = await this.baselineId();
    const reference = (await this.baseline())?.scenarios[scenarioId];
    return (await this.store.listBatches()).flatMap((batch) => {
      const entry = batch.scenarios[scenarioId];
      if (!entry) return [];
      const isBaseline = batch.id === baselineId;
      return [
        {
          batchId: batch.id,
          createdAt: batch.createdAt,
          model: batch.meta.model,
          promptHash: batch.meta.promptHash,
          runs: entry.runs,
          passed: entry.passed,
          notRun: entry.notRun,
          isBaseline,
          ...(reference && !isBaseline && { class: classify(reference, entry) }),
        },
      ];
    });
  }

  private async baselineId() {
    return (await this.store.baselines()).at(-1)?.batchId;
  }

  private async baseline() {
    const id = await this.baselineId();
    return id ? this.store.getBatch(id) : undefined;
  }

  private async require(id: string) {
    const batch = await this.store.getBatch(id);
    if (!batch) throw new NotFoundException(say(`Nie znaleziono: seria ${id}`, `Not found: batch ${id}`));
    return batch;
  }
}
