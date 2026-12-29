/** Runs the local Postgres until it is told to stop. `bun run start` does this by itself; alone it serves an agent started on its own. */
import { answers, dataFolder, localAddress, startServer } from "./server";

const address = localAddress();
const { hostname, port, password, host } = new URL(address);
if (await answers(address)) {
  console.log(`Baza już działa: ${host}`);
  process.exit(0);
}
if (!["127.0.0.1", "localhost"].includes(hostname)) {
  console.error(`Baza pod adresem ${host} nie odpowiada.`);
  process.exit(1);
}
const server = await startServer({ folder: dataFolder(), port: Number(port), password: decodeURIComponent(password), onLost: () => {
  console.error("Baza przestała działać.");
  process.exit(1);
} });
console.log(`Baza działa: ${host}`);
let closing = false;
for (const signal of ["SIGINT", "SIGTERM"] as const) process.on(signal, () => {
  if (closing) return;
  closing = true;
  void server.stop().finally(() => process.exit(0));
});
