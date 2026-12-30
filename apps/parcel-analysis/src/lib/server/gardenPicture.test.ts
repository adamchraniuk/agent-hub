import { afterAll, afterEach, beforeAll, beforeEach, expect, spyOn, test } from "bun:test";
import { POST as picture } from "@/app/api/garden-picture/route";
import { PUT as project } from "@/app/api/project/route";
import { OLA, signedInAs, signedOut } from "@/testing/people";
import { emptyStore } from "@/testing/store";

const RECT = "206101_1.0013.366/46";
const JPEG = [0xff, 0xd8, 0xff, 0xe0];
const url = (mark: number) => `data:image/jpeg;base64,${Buffer.from([...JPEG, mark, 0xff, 0xd9]).toString("base64")}`;
const holder = globalThis as { parcelStore?: unknown; gardenPictures?: unknown };
const SETTINGS = ["MODEL", "IMAGE_MODEL", "OPENAI_API_KEY"] as const;
const before = SETTINGS.map((name) => process.env[name]);
let provider: ReturnType<typeof spyOn<typeof globalThis, "fetch">>;
let sent: { text: string; pictures: number[] }[];

beforeAll(async () => {
  signedInAs(OLA);
  holder.parcelStore = await emptyStore();
  Object.assign(process.env, { MODEL: "fake:demo", OPENAI_API_KEY: "x" });
  const layout = { name: "A", priority: "", rationale: "", elements: [{ id: "b", kind: "bed", label: "Rabata Anny Nowak, ul. Lipowa 7", x: 0, y: 0, width: 3, depth: 3, rotation: 0, plants: [{ name: "Jeżówka purpurowa", count: 5, spread: 0.4, height: 0.8 }] }] };
  const { status } = await project(new Request("http://localhost/x", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: RECT, patch: { variants: [{ layout, corrections: 0, edited: false }] } }) }));
  expect(status).toBe(200);
});
beforeEach(() => {
  delete holder.gardenPictures;
  sent = [];
  provider = spyOn(globalThis, "fetch").mockImplementation((async (_: string, init: RequestInit) => {
    const form = init.body as FormData;
    const files = [...form.entries()].filter(([name]) => name.startsWith("image")).map(([, file]) => file as unknown as Blob);
    sent.push({ text: String(form.get("prompt")), pictures: await Promise.all(files.map(async (f) => new Uint8Array(await f.arrayBuffer())[4]!)) });
    return Response.json({ data: [{ b64_json: Buffer.from([...JPEG, 9]).toString("base64") }] });
  }) as unknown as typeof fetch);
});
afterEach(() => provider.mockRestore());
afterAll(() => {
  delete holder.parcelStore;
  delete holder.gardenPictures;
  signedOut();
  SETTINGS.forEach((name, i) => { if (before[i] === undefined) delete process.env[name]; else process.env[name] = before[i]; });
});

const ask = (more: object = {}) =>
  picture(new Request("http://localhost/x", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: RECT, variant: 0, ratio: "4:3", moment: { month: 8, hour: 12, years: 5 }, view: url(1), ...more }) }));

test("a model that takes several pictures gets the view first, then the board, and a text about both", async () => {
  process.env.IMAGE_MODEL = "openai:gpt-image-2";
  expect((await ask({ board: { image: url(2), photos: ["Jeżówka purpurowa"] } })).status).toBe(200);
  expect(sent.map((s) => s.pictures)).toEqual([[1, 2]]);
  expect(sent[0]!.text).toContain("THE PLANT BOARD");
  for (const secret of [RECT, "366", "Nowak", "Lipowa", OLA.name]) expect(sent[0]!.text).not.toContain(secret);
});

test("a model that takes one picture gets the view and a text without the board", async () => {
  process.env.IMAGE_MODEL = "openai:dall-e-2";
  expect((await ask({ board: { image: url(2), photos: [] } })).status).toBe(200);
  expect(sent.map((s) => s.pictures)).toEqual([[1]]);
  expect(sent[0]!.text).not.toContain("BOARD");
});

test("a request without the board works as before", async () => {
  process.env.IMAGE_MODEL = "openai:gpt-image-2";
  expect((await ask()).status).toBe(200);
  expect(sent.map((s) => s.pictures)).toEqual([[1]]);
});

test("a board that is not a JPEG picture is refused before anything is paid for", async () => {
  process.env.IMAGE_MODEL = "openai:gpt-image-2";
  expect((await ask({ board: { image: `data:image/jpeg;base64,${Buffer.from("<svg>").toString("base64")}`, photos: [] } })).status).toBe(502);
  expect(sent).toEqual([]);
});
