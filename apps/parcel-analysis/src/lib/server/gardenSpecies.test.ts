import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, spyOn, test } from "bun:test";
import type { Database } from "database";
import { testDatabase } from "database/testing";
import { POST as chat } from "@/app/api/agent/chat/route";
import { POST as layouts } from "@/app/api/layouts/route";
import { PUT as change } from "@/app/api/project/route";
import { POST as revise } from "@/app/api/revise/route";
import * as fake from "@/testing/fakeModel";
import { OLA, signedInAs, signedOut } from "@/testing/people";
import type { Project } from "../project";
import { poisonOf } from "../garden/catalogue";
import { designText } from "../garden/designText";
import type { Layout, LayoutElement, Plant } from "../types";
import { openParcelDatabase, projectStore, withCatalogue } from "./store";

const holder = globalThis as { parcelStore?: unknown };
const before = process.env.MODEL;
const PLOT = "326201_1.2010.9/36";
const agent = spyOn(fake, "fakeCall");
let db: Database;
let prompts: string[] = [];

beforeAll(async () => {
  signedInAs(OLA);
  process.env.MODEL = "fake:demo";
  db = openParcelDatabase(await testDatabase());
  holder.parcelStore = projectStore(db);
});
beforeEach(async () => { prompts = []; await db.run("TRUNCATE projects"); });
afterEach(async () => { await db.run("UPDATE species SET hidden = false, care = starter->'care', spread = (starter->>'spread')::float, name_pl = starter->>'name_pl'"); });
afterAll(async () => {
  agent.mockRestore();
  delete holder.parcelStore;
  signedOut();
  if (before === undefined) delete process.env.MODEL;
  else process.env.MODEL = before;
  await db.close();
});

const post = async (route: (r: Request) => Promise<Response>, body: object, language = "pl") => {
  const response = await route(new Request("http://localhost/x", { method: "POST", body: JSON.stringify(body), headers: { "Content-Type": "application/json", "Accept-Language": language } }));
  const answer = (await response.json()) as Project & { error?: string };
  expect(answer.error).toBeUndefined();
  return answer;
};
const save = (patch: object) => post(change, { id: PLOT, patch });

type Asked = { species: string; variety?: string; count: number; spread?: number; height?: number };
const thing = (over: object) => ({ shape: "rectangle", x: null, y: null, width: null, depth: null, rotation: 0, points: null, curved: null, existing: null, height: null, spaces: null, item: null, piece: null, plants: null, ...over });
const planted = (plants: Asked[]) => plants.map((p) => ({ variety: null, spread: null, height: null, ...p }));
const bed = (plants: Asked[], over: object = {}) => thing({ id: "bed", kind: "bed", label: "Rabata", x: 31, y: 17, width: 5, depth: 4, plants: planted(plants), ...over });
const tree = (plant: Asked, over: object = {}) => thing({ id: "tree", kind: "tree", label: "Drzewo", shape: "ellipse", x: 34.58, y: 29.14, width: 1, depth: 1, plants: planted([plant]), ...over });
const basis = [
  thing({ id: "terrace", kind: "terrace", label: "Taras", x: 24, y: 17, width: 4, depth: 4 }),
  thing({ id: "table", kind: "furniture", label: "Stół", item: "dining", x: 24, y: 17, width: 3, depth: 2.6, height: 0.75 }),
];
const answer = (elements: object[], over: object = {}) => ({ rationale: "Prosty ogród.", language: "pl", ground: null, safeFor: [], wanted: [], takenOut: null, missing: [], elements: [...basis, ...elements], ...over });

/** The model gives these answers one after another in each variant, and the last one again and again. */
function answers(...all: object[]) {
  const given = new Map<string, number>();
  agent.mockImplementation((async ({ prompt, schema }: Parameters<typeof fake.fakeCall>[0]) => {
    prompts.push(prompt);
    const variant = /^Variant: (.*)$/m.exec(prompt)?.[1] ?? "";
    const n = given.get(variant) ?? 0;
    given.set(variant, n + 1);
    return { value: schema.parse(all[Math.min(n, all.length - 1)]), usage: { input: 1, output: 1 } };
  }) as typeof fake.fakeCall);
}
const design = async (language?: string) => { await save({ skillId: "garden" }); return (await post(layouts, { id: PLOT }, language)).variants[0]!; };
const revised = async (request: string) => (await post(revise, { id: PLOT, variant: 0, request })).variants[0]!;
const told = (layout: Layout) => withCatalogue(async () => designText(layout));
const plants = (elements: LayoutElement[], id = "bed") => elements.find((e) => e.id === id)?.plants;
/** Saves a garden as an older version of the app did. */
const saved = (own: Plant[], over: Partial<LayoutElement> = {}, more: LayoutElement[] = []) => save({
  skillId: "garden",
  variants: [{ corrections: 0, edited: false, layout: { name: "Wypoczynek", priority: "", rationale: "", elements: [
    { id: "terrace", kind: "terrace", label: "Taras", x: 24, y: 17, width: 4, depth: 4, rotation: 0 },
    { id: "table", kind: "furniture", label: "Stół", item: "dining", x: 24, y: 17, width: 3, depth: 2.6, rotation: 0, height: 0.75 },
    { id: "bed", kind: "bed", label: "Rabata", x: 31, y: 17, width: 5, depth: 4, rotation: 0, plants: own, ...over }, ...more,
  ] } }],
});

const ROSES = { species: "rose", count: 22 };

describe("new plants", () => {
  test("carry the id of a species, and code writes the name and the size", async () => {
    answers(answer([bed([{ species: "rose", variety: "The Fairy", count: 12, spread: 3, height: 9 }, { species: "sage", count: 20 }]), tree({ species: "cherry", count: 1 })]));
    const { layout, corrections } = await design();
    expect(corrections).toBe(0);
    expect(plants(layout.elements)).toEqual([
      { species: "rose", name: "Róża okrywowa 'The Fairy'", count: 12, spread: 0.8, height: 0.8 },
      { species: "sage", name: "Szałwia omszona", count: 20, spread: 0.4, height: 0.5 },
    ]);
    expect(layout.elements.find((e) => e.id === "tree")).toMatchObject({ width: 4, depth: 4, height: 5, plants: [{ species: "cherry", name: "Wiśnia piłkowana", count: 1, spread: 4, height: 5 }] });
  });

  test("have English names in a garden with English labels", async () => {
    answers(answer([bed([{ species: "rose", variety: "'The Fairy'", count: 22 }])], { language: "en" }));
    expect(plants((await design()).layout.elements)![0]!.name).toBe("Ground cover rose 'The Fairy'");
  });

  test("of an unknown or a hidden species go back to the model", async () => {
    await db.run("UPDATE species SET hidden = true WHERE id = 'sage'");
    answers(answer([bed([ROSES, { species: "sage", count: 3 }]), tree({ species: "magnolia", count: 1 })]), answer([bed([ROSES]), tree({ species: "cherry", count: 1 })]));
    const { layout, corrections } = await design();
    expect(corrections).toBe(1);
    const back = prompts.filter((p) => p.includes("It breaks these rules"));
    expect(back[0]).toContain("magnolia");
    expect(back[0]).toMatch(/- bed: .*sage/);
    expect(prompts[0]).not.toMatch(/^- sage:/m);
    expect(prompts[0]).toMatch(/^- rose:/m);
    expect(layout.elements.flatMap((e) => e.plants?.map((p) => p.species) ?? [])).toEqual(["rose", "cherry"]);
  });

  test("of an unknown species never get into the garden, and the person hears it", async () => {
    answers(answer([bed([ROSES, { species: "magnolia", count: 1 }]), tree({ species: "Dąb szypułkowy", count: 1 })]));
    const { layout, corrections } = await design();
    expect(corrections).toBe(3);
    expect(layout.elements.map((e) => e.id)).toEqual(["terrace", "table", "bed"]);
    expect(plants(layout.elements)).toHaveLength(1);
    expect(await told(layout)).toMatch(/Pominięto.*magnolia.*Dąb szypułkowy/);
  });

  test("stand as trees also when the answer leaves the size of the crown to code, and an element without a place goes back", async () => {
    answers(answer([bed([ROSES]), tree({ species: "cherry", count: 1 }, { width: null, depth: null }), thing({ id: "shed", kind: "shed", label: "Domek" })]), answer([bed([ROSES]), tree({ species: "cherry", count: 1 }, { width: null, depth: null })]));
    const { layout, corrections } = await design();
    expect(corrections).toBe(1);
    expect(prompts.find((p) => p.includes("It breaks these rules"))).toContain("- shed: ");
    expect(layout.elements.find((e) => e.id === "tree")).toMatchObject({ x: 34.58, y: 29.14, width: 4, depth: 4, height: 5, round: true });
  });

  test("stand as trees only when the species is a tree, and in beds only when it is not", async () => {
    answers(answer([bed([ROSES, { species: "birch", count: 1 }]), tree({ species: "lavender", count: 1 })]), answer([bed([ROSES])]));
    expect((await design()).corrections).toBe(1);
    expect(prompts.find((p) => p.includes("It breaks these rules"))).toMatch(/birch[\s\S]*lavender/);
  });

  test("are chosen from one list in all corrections, also when an admin changes it meanwhile", async () => {
    answers(answer([bed([ROSES, { species: "magnolia", count: 1 }])]), answer([bed([ROSES])]));
    const plain = agent.getMockImplementation()!;
    agent.mockImplementation((async (request: Parameters<typeof fake.fakeCall>[0]) => {
      await db.run("UPDATE species SET spread = 2, hidden = true WHERE id = 'rose'");
      return plain(request);
    }) as typeof fake.fakeCall);
    expect(plants((await design()).layout.elements)).toEqual([{ species: "rose", name: "Róża okrywowa", count: 22, spread: 0.8, height: 0.8 }]);
  });
});

describe("plants that are already there", () => {
  test("marked as existing may be of any species and keep their own size", async () => {
    answers(answer([bed([ROSES]), tree({ species: "stary dąb", count: 1, spread: 7, height: 14 }, { existing: true, width: 7, depth: 7 })]));
    const { layout, corrections } = await design();
    expect(corrections).toBe(0);
    expect(layout.elements.find((e) => e.id === "tree")).toMatchObject({ existing: true, width: 7, plants: [{ name: "stary dąb", count: 1, spread: 7, height: 14 }] });
  });

  const OLD: Plant[] = [
    { name: "Magnolia gwiaździsta", count: 1, spread: 2, height: 2.5 },
    { name: "Róże okrywowe 'The Fairy'", count: 12, spread: 0.6, height: 0.5 },
    { name: "Szałwia omszona 'Caradonna'", count: 15, spread: 0.4, height: 0.5 },
  ];
  /** What the prompt says about the bed of the saved garden. */
  const shown = () => (JSON.parse(/The current layout:\n(\[.*\])$/m.exec(prompts[0]!)![1]!) as { id: string; plants: Asked[] }[]).find((e) => e.id === "bed")!.plants;

  test("in a saved garden keep names and sizes, whatever the list says now", async () => {
    await saved(OLD);
    await db.run("UPDATE species SET hidden = true, name_pl = 'Szałwia zmieniona' WHERE id = 'sage'");
    agent.mockImplementation((async ({ prompt, schema }: Parameters<typeof fake.fakeCall>[0]) => {
      prompts.push(prompt);
      return { value: schema.parse(answer([bed([...shown(), { species: "cranesbill", count: 5 }])])), usage: { input: 1, output: 1 } };
    }) as typeof fake.fakeCall);
    const { layout, corrections } = await revised("Dosadź coś niskiego");
    expect(corrections).toBe(0);
    expect(plants(layout.elements)).toEqual([...OLD, { species: "cranesbill", name: "Bodziszek korzeniasty", count: 5, spread: 0.4, height: 0.3 }]);
  });

  test("a saved tree keeps its crown, also when the answer gives another one", async () => {
    const own = { id: "tree", kind: "tree", label: "Magnolia", x: 34.58, y: 29.14, width: 3.4, depth: 3.4, rotation: 0, round: true, height: 4, plants: [{ name: "Magnolia", count: 1, spread: 3, height: 4 }] } as const;
    await saved(OLD, {}, [{ ...own, plants: [...own.plants] }]);
    agent.mockImplementation((async ({ prompt, schema }: Parameters<typeof fake.fakeCall>[0]) => {
      prompts.push(prompt);
      const code = /^- (kept:\d+): 1 x Magnolia, 3 x 4 m, species not known$/m.exec(prompt)![1]!;
      return { value: schema.parse(answer([bed(shown()), tree({ species: code, count: 1 }, { label: "Magnolia" })])), usage: { input: 1, output: 1 } };
    }) as typeof fake.fakeCall);
    const { layout } = await revised("Większy taras");
    expect(layout.elements.find((e) => e.id === "tree")).toEqual({ ...own, plants: [...own.plants] });
  });

  test("do not multiply when their species is not known", async () => {
    await saved(OLD);
    let asked = 0;
    agent.mockImplementation((async ({ prompt, schema }: Parameters<typeof fake.fakeCall>[0]) => {
      prompts.push(prompt);
      const [magnolia, ...rest] = shown();
      return { value: schema.parse(answer([bed(asked++ ? [magnolia!, ...rest] : [{ ...magnolia!, count: 2 }, ...rest])])), usage: { input: 1, output: 1 } };
    }) as typeof fake.fakeCall);
    const { layout, corrections } = await revised("Więcej magnolii");
    expect(corrections).toBe(1);
    expect(prompts[1]).toContain("Magnolia gwiaździsta");
    expect(plants(layout.elements)).toEqual(OLD);
  });

  test("get no id by a change, while the same plant in a new place does", async () => {
    const rose = { name: "Róże okrywowe", count: 22, spread: 0.8, height: 0.8 };
    await saved([rose]);
    answers(answer([bed([ROSES]), bed([{ species: "rose", count: 12 }], { id: "new", x: 31, y: 24, width: 4, depth: 3 })]));
    const { layout } = await revised("Dosadź róże");
    expect(plants(layout.elements)).toEqual([rose]);
    expect(plants(layout.elements, "new")).toEqual([{ ...rose, count: 12, species: "rose" }]);
  });

  test("that a change takes out are named", async () => {
    await saved([...OLD, { name: "Hosta", count: 2, spread: 0.8, height: 0.6 }]);
    answers(answer([bed([ROSES])]));
    expect(await told((await revised("Same róże")).layout)).toContain("Nie ma już w ogrodzie: Magnolia gwiaździsta, Róże okrywowe 'The Fairy', Szałwia omszona 'Caradonna', Hosta.");
  });

  test("keep the species that the palette gave them", async () => {
    await saved([{ species: "rose", name: "Róża okrywowa", count: 22, spread: 0.8, height: 0.8 }]);
    answers(answer([bed([ROSES])], { language: "en" }));
    const { layout } = await revised("Remove nothing");
    expect(plants(layout.elements)).toEqual([{ species: "rose", name: "Róża okrywowa", count: 22, spread: 0.8, height: 0.8 }]);
  });
});

const wishes = (text: string) => save({ brief: { buildingType: "", minArea: null, wishes: text } });
const back = () => prompts.filter((p) => p.includes("It breaks these rules")).map((p) => p.split("It breaks these rules")[1]!);

describe("light, ground and the needs of neighbours", () => {
  test("the prompt says where the sun is and what each species needs, without the long texts", async () => {
    answers(answer([bed([ROSES])]));
    await design();
    expect(prompts[0]).toMatch(/- sun: \(\d+, \d+\)/);
    expect(prompts[0]).toMatch(/^- lavender: Lawenda wąskolistna \/ English lavender, shrub, 0\.45 x 0\.5 m, light sun, soil sand\/loam\/chalk, pH neutral\/alkaline, moisture dry, .*to people: no, to pets: YES$/m);
    expect(prompts[0]).toMatch(/^- miscanthus: .*to people: NOT KNOWN, to pets: NOT KNOWN$/m);
    expect(prompts[0]).not.toContain("https://");
    expect(/<species>[\s\S]*<\/species>/.exec(prompts[0]!)![0].length).toBeLessThan(12_000);
  });

  test("opposite needs in one bed go back to the model", async () => {
    answers(answer([bed([{ species: "rhododendron", count: 3 }, { species: "lavender", count: 14 }])]), answer([bed([ROSES])]));
    expect((await design()).corrections).toBe(1);
    expect(back()[0]).toMatch(/opposite needs in one bed\].*Różanecznik.*Lawenda.*światło, odczyn gleby/);
  });

  test("a plant for shade in the full sun goes back to the model", async () => {
    answers(answer([bed([{ species: "hosta", count: 20 }])]), answer([bed([ROSES])]));
    expect((await design()).corrections).toBe(1);
    expect(back()[0]).toMatch(/\[light\] bed: Funkia Siebolda gets about \d+ hours/);
  });

  test("the ground counts only when the person's own words say it", async () => {
    await wishes("Mam ciężką glinę, chcę ogród");
    const ground = { words: "ciężką glinę", soil: ["clay"], ph: [], moisture: [] };
    answers(answer([bed([{ species: "blue-fescue", count: 90 }])], { ground }), answer([bed([ROSES])], { ground }));
    const known = await design();
    expect(known.corrections).toBe(1);
    expect(back()[0]).toContain("[ground] bed: blue-fescue");
    expect(await told(known.layout)).toBe("Prosty ogród.");

    prompts = [];
    await wishes("Chcę ogród");
    const guessed = await design();
    expect(guessed.corrections).toBe(0);
    expect(await told(guessed.layout)).toContain("Nie wiem, jaka jest tu gleba, więc przed zakupem roślin sprawdź");
  });

  test("a change that plants nothing new does not speak about the ground again", async () => {
    await saved([{ species: "rose", name: "Róża okrywowa", count: 22, spread: 0.8, height: 0.8 }]);
    answers(answer([bed([ROSES])]));
    expect(await told((await revised("Większy taras")).layout)).toBe("Prosty ogród.");
  });

  test("a species without care data is accepted", async () => {
    await db.run("UPDATE species SET care = NULL WHERE id = 'rose'");
    await wishes("Mam glinę");
    answers(answer([bed([{ species: "rose", count: 12 }, { species: "sage", count: 20 }])], { ground: { words: "glinę", soil: ["clay"], ph: [], moisture: [] } }), answer([bed([ROSES])], { ground: { words: "glinę", soil: ["clay"], ph: [], moisture: [] } }));
    await design();
    expect(back()[0]).toContain("[ground] bed: sage");
    expect(back()[0]).not.toContain("rose");
  });

  test("a garden with opposite needs that the person planted is exported", async () => {
    await saved([{ name: "Różanecznik", count: 3, spread: 1.6, height: 1.8 }, { name: "Lawenda wąskolistna", count: 14, spread: 0.45, height: 0.5 }]);
    const { GET: pdf } = await import("@/app/api/export/pdf/route");
    expect((await pdf(new Request(`http://localhost/x?id=${encodeURIComponent(PLOT)}`))).status).toBe(200);
  });
});

describe("what the person asked for", () => {
  test("a plant that is not in the list is named with the closest one, in the language of the garden", async () => {
    await saved([{ species: "rose", name: "Róża okrywowa", count: 22, spread: 0.8, height: 0.8 }]);
    const missing = [{ asked: "magnolia", instead: "cherry (Wiśnia piłkowana)" }];
    answers(answer([bed([ROSES]), tree({ species: "cherry", count: 1 })], { missing }));
    expect(await told((await revised("Posadź magnolię")).layout)).toContain("Nie mamy na liście rośliny „magnolia”. Najbliższy gatunek z listy: Wiśnia piłkowana.");
    answers(answer([bed([ROSES])], { missing: [{ asked: "magnolia", instead: "dogwood-from-nowhere" }, { asked: "Rose", instead: null }], language: "en" }));
    const rationale = await told((await revised("Plant a magnolia")).layout);
    expect(rationale).toContain("The plant “magnolia” is not on our list.");
    expect(rationale).not.toMatch(/closest|“Rose”/);
  });

  test("the chat says it too, also when it makes new variants", async () => {
    await save({ skillId: "garden" });
    answers(answer([bed([ROSES, { species: "lavender", count: 2 }])], { safeFor: ["pets"], missing: [{ asked: "magnolia", instead: "cherry" }] }));
    const scripted = agent.getMockImplementation()!;
    agent.mockImplementation((async (request: Parameters<typeof fake.fakeCall>[0]) =>
      request.prompt.startsWith("<garden>") ? scripted(request) : { value: request.schema.parse({ action: "layout", skill: "garden", variant: null, answer: null, add: [], remove: [], asks: false }), usage: { input: 1, output: 1 } }) as typeof fake.fakeCall);
    const response = await chat(new Request("http://localhost/x", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text: "Zaprojektuj ogród z magnolią", last: { parcelId: PLOT }, skills: [] }) }));
    const text = (await response.text()).split("\n\n").filter((l) => l.startsWith("data: {")).map((l) => JSON.parse(l.slice(6)) as { type: string; delta?: string }).map((c) => c.delta ?? "").join("");
    expect(text).toContain("Gotowe warianty");
    expect(text).toContain("Nie mamy na liście rośliny „magnolia”");
    expect(text.split("Nie mamy na liście").length - 1).toBe(1);
    expect(text.split("Trujące dla zwierząt: Lawenda wąskolistna.").length - 1).toBe((await post(change, { id: PLOT, patch: {} })).variants.length);
  });

  test("poisonous plants go back when there are pets, and what is disputed or not known is named", async () => {
    await wishes("Mam kota");
    await db.run("UPDATE species SET care = jsonb_set(care, '{poisonous,pets}', '\"disputed\"') WHERE id = 'catmint'");
    const mixed = [{ species: "rose", count: 8 }, { species: "catmint", count: 10 }, { species: "miscanthus", count: 3 }];
    answers(answer([bed([...mixed, { species: "lavender", count: 10 }])], { safeFor: ["pets"] }), answer([bed(mixed)], { safeFor: ["pets"] }));
    const { layout, corrections } = await design();
    expect(corrections).toBe(1);
    expect(back()[0]).toContain("[poisonous] bed: lavender");
    expect(await told(layout)).toContain("Źródła się różnią, czy trujące dla zwierząt są: Kocimiętka Faassena. Nie wiadomo, czy trujące dla zwierząt są: Miskant chiński.");
    expect(await told(layout)).not.toMatch(/bezpieczn/);
  });

  test("a poisonous plant that the person names stays, with a warning", async () => {
    await wishes("Mam kota i chcę lawendę");
    answers(answer([bed([{ species: "rose", count: 12 }, { species: "lavender", count: 20 }])], { safeFor: ["pets"], wanted: [{ species: "lavender", words: "chcę lawendę" }] }));
    const { layout, corrections } = await design();
    expect(corrections).toBe(0);
    expect(await told(layout)).toContain("Trujące dla zwierząt: Lawenda wąskolistna.");
  });

  test("a warning about poisonous plants is never cut off, however much else there is to say", async () => {
    const gone = (bed: number) => Array.from({ length: 12 }, (_, i): Plant => ({ name: `Dawna roślina ${bed}-${i} `.padEnd(80, "x"), count: 1, spread: 0.3, height: 0.3 }));
    const beds = [1, 2, 3, 4, 5].map((n): LayoutElement => ({ id: `old-${n}`, kind: "bed", label: `Stara ${n}`, x: 24 + n, y: 24, width: 1, depth: 1, rotation: 0, plants: gone(n) }));
    await saved([{ species: "rose", name: "Róża okrywowa", count: 22, spread: 0.8, height: 0.8 }], {}, beds);
    answers(answer([bed([{ species: "rose", count: 12 }, { species: "lavender", count: 20 }])], { safeFor: ["pets"], rationale: "Długi opis ogrodu. ".repeat(75) }));
    const { layout } = await revised("Usuń stare rabaty i posadź lawendę, mam kota");
    const rationale = await told(layout);
    expect(rationale).toContain("Nie ma już w ogrodzie: Dawna roślina 1-0");
    expect(rationale).toContain("Trujące dla zwierząt: Lawenda wąskolistna.");
    expect(layout.about!.notes.length).toBeLessThanOrEqual(4000);
  });
});

describe("what a review found", () => {
  const YEW = [{ species: "yew", count: 6 }];

  test.each(["Mam psa. Bez cisa, bo jest trujący", "I have a dog, no yew please", "Mam psa i zależy mi na ciszy"])("a poisonous plant goes back when the person did not ask for it: %s", async (words) => {
    await wishes(words);
    answers(answer([bed(YEW)], { safeFor: ["pets"] }), answer([bed([ROSES])], { safeFor: ["pets"] }));
    const { layout } = await design();
    expect(back()[0]).toContain("[poisonous] bed: yew");
    expect(plants(layout.elements)!.map((p) => p.species)).toEqual(["rose"]);
  });

  test("a wish that the person's words do not hold does not count", async () => {
    await wishes("Mam psa");
    answers(answer([bed(YEW)], { safeFor: ["pets"], wanted: [{ species: "yew", words: "chcę cisa" }] }));
    expect((await design()).corrections).toBe(3);
  });

  test("a plant that only shares a word with ours is named as missing", async () => {
    await wishes("Posadź różę pnącą i hortensje bukietowe");
    answers(answer([bed([ROSES])], { missing: [{ asked: "róża pnąca", instead: "rose" }, { asked: "róże okrywowe", instead: null }] }));
    const text = await told((await design()).layout);
    expect(text).toContain("Nie mamy na liście rośliny „róża pnąca”. Najbliższy gatunek z listy: Róża okrywowa.");
    expect(text).not.toContain("„róże okrywowe”");
  });

  test("a plant drawn as already growing is named when nobody knows it", async () => {
    answers(answer([bed([ROSES]), tree({ species: "Magnolia", count: 1, spread: 4, height: 5 }, { existing: true, width: 4, depth: 4 })]));
    expect(await told((await design()).layout)).toContain("Narysowane jako rośliny, które już tu rosną, ale nie ma ich na naszej liście: Magnolia.");
  });

  test("an old plant with only a similar name is never called harmless", async () => {
    await saved([{ name: "Christmas rose", count: 5, spread: 0.8, height: 0.8 }]);
    answers(answer([bed([{ species: "kept:1", count: 5 }])], { safeFor: ["pets", "children"] }));
    const text = await told((await revised("Mam kota i małe dziecko")).layout);
    expect(text).toContain("Nie wiadomo, czy trujące dla zwierząt są: Christmas rose.");
    expect(text).toContain("Nie wiadomo, czy trujące dla dzieci są: Christmas rose.");
    await withCatalogue(async () => {
      expect(["Lenten rose", "Róża okrywowa 'The Fairy'", "Róże okrywowe", "Cis japoński"].map((name) => poisonOf({ name }, "pets"))).toEqual(["unknown", "no", "no", "yes"]);
    });
  });

  test("plants that a change loses without a wish go back, and the attempt that kept them wins", async () => {
    const rose = { species: "rose", name: "Róża okrywowa", count: 22, spread: 0.8, height: 0.8 };
    await saved([rose]);
    const broken = answer([bed([ROSES]), tree({ species: "magnolia", count: 1 }), tree({ species: "nothing", count: 1 }, { id: "second" })]);
    answers(broken, answer([bed([{ species: "rose", count: 4 }])]));
    const { layout } = await revised("Dodaj ławkę");
    expect(back()[1]).toContain("[lost plants] the garden had 22 x Róża okrywowa, and your layout has 4");
    expect(plants(layout.elements)).toEqual([rose]);
    answers(answer([bed([{ species: "rose", count: 4 }])], { takenOut: "Mniej róż" }));
    prompts = [];
    const asked = await revised("Mniej róż");
    expect(prompts.join()).not.toContain("[lost plants]");
    expect(await told(asked.layout)).toContain("Mniej niż wcześniej: Róża okrywowa (22 → 4).");
  });

  test("a design too large to be saved goes back, and the simpler one is saved", async () => {
    const many = ["rose", "sage", "catmint", "lavender", "coneflower", "sedum", "rudbeckia", "hosta", "peony", "aster"].map((species) => ({ species, count: 300 }));
    const large = [1, 2, 3, 4, 5].map((n) => bed(many, { id: `bed-${n}`, x: 24 + n, y: 24, width: 1, depth: 1 }));
    answers(answer(large), answer([bed([ROSES])]));
    const { layout } = await design();
    expect(back()[0]).toMatch(/\[too large\].*15000 plants, at most 12000/);
    expect(plants(layout.elements)!.map((p) => p.count)).toEqual([22]);
  });

  test("the words about poison follow a change by hand and a later change without that wish", async () => {
    await wishes("Mam kota");
    answers(answer([bed([ROSES])], { safeFor: ["pets"] }));
    const { layout } = await design();
    expect(await told(layout)).toContain("żadna z tych roślin nie jest trująca dla zwierząt");
    const yew = { species: "yew", name: "Cis pospolity", count: 1, spread: 1, height: 1 };
    const byHand = { ...layout, elements: layout.elements.map((e) => (e.id === "bed" ? { ...e, plants: [...e.plants!, yew] } : e)) };
    expect(await told(byHand)).toContain("Trujące dla zwierząt: Cis pospolity.");
    expect(await told(byHand)).not.toContain("żadna z tych roślin");
    answers(answer([bed([ROSES])]));
    expect((await revised("Większy taras")).layout.about!.safeFor).toEqual(["pets"]);
  });
});

describe("questions about care", () => {
  const ask = async (text: string) => {
    prompts = [];
    agent.mockImplementation((async ({ prompt, schema }: Parameters<typeof fake.fakeCall>[0]) => {
      prompts.push(prompt);
      return { value: schema.parse({ action: "question", skill: null, variant: null, answer: "Odpowiedź." }), usage: { input: 1, output: 1 } };
    }) as typeof fake.fakeCall);
    await (await chat(new Request("http://localhost/x", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text, last: { parcelId: PLOT }, skills: [] }) }))).text();
    return prompts[0]!;
  };

  test("the model gets the data of the plants that the question names", async () => {
    const seen = await ask("Kiedy ciąć lawendę?");
    expect(seen).toMatch(/^- lavender: .*survives -20 °C$/m);
    expect(seen).toMatch(/lavender, pruning: .*\p{L}/u);
    expect(seen).not.toMatch(/rose, pruning:/);
    expect(await ask("How do I prune the hydrangeas?")).toMatch(/hydrangea, pruning: [A-Z]/);
  });

  test("the model knows which plants stand in the garden, and what is not known about them", async () => {
    await saved([{ name: "Magnolia gwiaździsta", count: 1, spread: 2, height: 2.5 }, { species: "periwinkle", name: "Barwinek pospolity", count: 9, spread: 0.4, height: 0.15 }]);
    await db.run("UPDATE species SET hidden = true WHERE id = 'periwinkle'");
    const seen = await ask("Czy coś tu jest trujące dla psa?");
    expect(seen).toMatch(/Magnolia gwiaździsta.*no data/);
    expect(seen).toMatch(/9 x Barwinek pospolity \(periwinkle\)/);
    expect(seen).toMatch(/^- periwinkle: .*to pets: YES.*no longer offered$/m);
    expect(seen).toMatch(/periwinkle, poison: /);
  });

  test("a message about a house carries no list of plants", async () => {
    expect(await ask("Jak szeroka jest działka?")).not.toContain("- lavender:");
  });
});

test("the saved demo answer of the test model needs no correction", async () => {
  agent.mockRestore();
  await save({ skillId: "garden" });
  const { variants } = await post(layouts, { id: PLOT });
  expect(variants.map((v) => v.corrections)).toEqual([0, 0]);
});
