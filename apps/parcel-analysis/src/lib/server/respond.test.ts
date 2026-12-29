import { expect, test } from "bun:test";
import { openDatabase } from "database";
import { shownError } from "./respond";

test("a person never reads where the database is or what it said", async () => {
  const away = openDatabase({ schema: "parcel", migrations: [], url: "postgres://agent_hub:secret@127.0.0.1:1/agent_hub" });
  const shown = shownError(await away.all("SELECT 1").catch((error: unknown) => error));
  expect(shown).toMatch(/Spróbuj ponownie|Try again/);
  expect(shown).not.toMatch(/127\.0\.0\.1|ECONN|secret/);
});
