import { config } from "./lib/config";
import { startWorker } from "./lib/queue/work";
import { store } from "./lib/store/db";

const TRIES = 8;
const minutes = Number(process.env.TASK_MINUTES);
const start = async (left = TRIES): Promise<Awaited<ReturnType<typeof startWorker>>> => {
  try {
    const { agents, hub } = config.places();
    return await startWorker(store(), { concurrency: agents, desk: hub, limitMs: (minutes > 0 ? minutes : 20) * 60_000 });
  } catch (error) {
    // After a crash the old worker's sign of life lasts a few more seconds.
    if (!left) throw error;
    await new Promise((done) => setTimeout(done, 1500));
    return start(left - 1);
  }
};

const worker = await start();
console.log("Worker gotowy.");
let closing = false;
for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => {
    if (closing) return;
    closing = true;
    void worker.close().finally(() => process.exit(0));
  });
}
