/** Makes the account of an admin: `bun run admin you@example.com`. The password is typed, so it stays out of the shell history. */
import { createInterface } from "node:readline";
import { Writable } from "node:stream";
import { z } from "zod";
import { MIN_PASSWORD, openAccounts } from "./accounts/accounts.ts";
import { makeAdmin } from "./accounts/makeAdmin.ts";
import { readSettings } from "./core/settings.ts";

const email = z.email().safeParse(process.argv[2]);
if (!email.success) stop("Podaj e-mail: bun run admin ty@example.com");

const password = await ask(`Hasło (co najmniej ${MIN_PASSWORD} znaków): `);
if (password.length < MIN_PASSWORD) stop("Hasło jest za krótkie.");
if (process.stdin.isTTY && (await ask("Powtórz hasło: ")) !== password) stop("Hasła się różnią.");

const accounts = await openAccounts(readSettings()).catch((error: Error) => stop(`${error.message}\nBaza musi działać: uruchom „bun run start” albo samą bazę, „bun run database”.`));
const done = await makeAdmin(accounts, email.data!, password);
await accounts.close();
console.log(done === "created" ? `Konto admina ${email.data} jest gotowe.` : `Konto ${email.data} ma nowe hasło i rolę admina.`);
process.exit(0);

function stop(message: string): never {
  console.error(message);
  process.exit(1);
}

function ask(question: string): Promise<string> {
  process.stdout.write(question);
  const silent = new Writable({ write: (_chunk, _encoding, done) => done() });
  const lines = createInterface({ input: process.stdin, output: silent, terminal: process.stdin.isTTY });
  return new Promise((answer) => {
    lines.once("line", (line) => { answer(line); lines.close(); process.stdout.write("\n"); });
    lines.once("close", () => answer(""));
  });
}
