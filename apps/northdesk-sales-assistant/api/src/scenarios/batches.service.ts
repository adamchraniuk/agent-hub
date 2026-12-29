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

  list(): BatchSummary[] {
    const baseline = this.baseline();
    return this.store.listBatches().map((batch) => {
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
        isBaseline: batch.id === this.baselineId(),
        ...(comparison && {
          comparison: { baselineId: comparison.baselineId, changed: comparison.changed, counts: comparison.counts },
        }),
      };
    });
  }

  detail(id: string): BatchDetail {
    const batch = this.require(id);
    const baseline = this.baseline();
    return {
      batch,
      isBaseline: batch.id === this.baselineId(),
      baselines: this.store.baselines(),
      ...(baseline && baseline.id !== batch.id && { comparison: compareBatches(baseline, batch) }),
    };
  }

  setBaseline(id: string) {
    return this.store.setBaseline(this.require(id).id, this.now().toISOString());
  }

  /** The scenario's results in every batch it was part of, newest first, classified against the baseline in force. */
  history(scenarioId: string): ScenarioHistoryEntry[] {
    const baselineId = this.baselineId();
    const reference = this.baseline()?.scenarios[scenarioId];
    return this.store.listBatches().flatMap((batch) => {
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

  private baselineId() {
    return this.store.baselines().at(-1)?.batchId;
  }

  private baseline() {
    const id = this.baselineId();
    return id ? this.store.getBatch(id) : undefined;
  }

  private require(id: string) {
    const batch = this.store.getBatch(id);
    if (!batch) throw new NotFoundException(say(`Nie znaleziono: seria ${id}`, `Not found: batch ${id}`));
    return batch;
  }
}
