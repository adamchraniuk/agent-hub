import { type Batch, type Comparison, renderComparison as render } from "evals";

export { CLASSES, classify, compareBatches, regressionCount } from "evals";

export const renderComparison = (comparison: Comparison, baseline: Batch, batch: Batch): string => render(comparison, baseline, batch, "Scenario model runs");
