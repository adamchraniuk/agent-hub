import { stopTestDatabases } from "database/testing";
import { startService } from "./service.ts";

/** The service with made-up people, for the browser tests. */
const { app, accounts, addPerson } = await startService({ url: new URL(process.env.AUTH_URL!), hubUrl: process.env.HUB_URL!, guestsPerMinute: 3 });
await addPerson("ada@example.com", "admin", "Ada Lis");
await addPerson("jan@example.com", "user", "Jan Kot");
await addPerson("ewa@example.com", "admin", "Ewa Sowa");
await addPerson("olga@example.com", "user", "Olga Bardzo-Długie-Nazwisko-Wielkopolska");
await addPerson("znaki@example.com", "user", "<img src=x onerror=alert(1)>");
const blocked = await addPerson("piotr@example.com", "user", "Piotr Żuk");
const { internalAdapter } = await accounts.auth.$context;
await internalAdapter.updateUser(blocked, { banned: true });

const stop = async () => {
  await app.close();
  await stopTestDatabases();
  process.exit(0);
};
process.on("SIGTERM", stop);
process.on("SIGINT", stop);
