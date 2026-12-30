import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import type { Database } from "database";
import { testDatabase } from "database/testing";
import { GET as state } from "@/app/api/state/route";
import { OLA, signedInAs, signedOut } from "@/testing/people";
import { chosenPiece, knownPieces } from "../garden/pieces/known";
import type { Piece } from "../garden/pieces/piece";
import { STARTER_PIECES } from "../garden/pieces/sets/rows";
import { openParcelDatabase, projectStore, withCatalogue } from "./store";

const holder = globalThis as { parcelStore?: unknown };
let db: Database;
beforeAll(async () => {
  signedInAs(OLA);
  db = openParcelDatabase(await testDatabase());
  holder.parcelStore = projectStore(db);
});
afterAll(async () => { delete holder.parcelStore; signedOut(); await db.close(); });

describe("the Pieces in the database", () => {
  test("start as the Sets have them, in their order", async () => {
    expect(await projectStore(db).pieces.all()).toEqual(STARTER_PIECES);
  });

  test("reach the browser with everything that it draws and filters by", async () => {
    const { pieces } = (await (await state(new Request("http://localhost/api/state"))).json()) as { pieces: Piece[] };
    expect(pieces.find((p) => p.id === "swing-nest")).toMatchObject({ set: "swing", name: { pl: "Huśtawka bocianie gniazdo" }, width: 2.6, depth: 1.8, height: 2.1, build: "pipe-frame" });
    expect(pieces).toHaveLength(STARTER_PIECES.length);
  });

  test("are one list for the whole of one request, and the next request sees a change", async () => {
    const width = () => knownPieces().find((p) => p.id === "swing-nest")!.width;
    await withCatalogue(async () => {
      await db.run("UPDATE pieces SET width = 2.8 WHERE id = 'swing-nest'");
      expect(width()).toBe(2.6);
    });
    await withCatalogue(async () => expect(width()).toBe(2.8));
    await db.run("UPDATE pieces SET width = 2.6 WHERE id = 'swing-nest'");
  });

  test("belong to an element only when it is of their Set", async () => {
    await withCatalogue(async () => {
      expect(chosenPiece({ kind: "furniture", item: "swing", piece: "swing-nest" })?.id).toBe("swing-nest");
      expect(chosenPiece({ kind: "furniture", item: "bench", piece: "swing-nest" })).toBeNull();
      expect(chosenPiece({ kind: "furniture", item: "swing", piece: "swing-gone" })).toBeNull();
    });
  });
});
