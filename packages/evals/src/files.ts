import { appendFile, mkdir, readdir } from "node:fs/promises";
import { dirname, join } from "node:path";
import type { Batch } from "./types";

/** One scenario in a line, so a diff of a baseline shows which ones changed. */
function written({ scenarios, ...batch }: Batch): string {
  const lines = Object.entries(scenarios).map(([id, scenario]) => `    ${JSON.stringify(id)}: ${JSON.stringify(scenario)}`);
  return `${JSON.stringify(batch, null, 2).slice(0, -2)},\n  "scenarios": {\n${lines.join(",\n")}\n  }\n}\n`;
}

const read = async (path: string): Promise<Batch | undefined> => {
  const file = Bun.file(path);
  return (await file.exists()) ? ((await file.json()) as Batch) : undefined;
};

/** The baseline of a measurement is in git. Its runs stay on this computer, because they are big and change each time. */
export function filesOf(root: string, name: string) {
  const [kept, local] = [join(root, "evals", name), join(root, ".local/evals/runs", name)];
  return {
    baseline: () => read(join(kept, "baseline.json")),
    async keepBaseline(batch: Batch, report: string) {
      await Bun.write(join(kept, "baseline.json"), written(batch));
      await Bun.write(join(kept, "baseline.md"), report);
      return kept;
    },
    async run(id: string): Promise<Batch | undefined> {
      if (id !== "latest") return read(join(local, `${id}.json`));
      const last = (await readdir(local).catch(() => [])).filter((file) => file.endsWith(".json")).sort().at(-1);
      return last ? read(join(local, last)) : undefined;
    },
    async saveRun(batch: Batch, report: string) {
      const path = join(local, batch.id);
      await Bun.write(`${path}.json`, written(batch));
      await Bun.write(`${path}.md`, report);
      return path;
    },
    /** At once after each run, so a stopped measurement does not lose what it paid for. */
    async addDetail(id: string, detail: object) {
      const path = join(local, `${id}.jsonl`);
      await mkdir(dirname(path), { recursive: true });
      await appendFile(path, `${JSON.stringify(detail)}\n`);
    },
  };
}
