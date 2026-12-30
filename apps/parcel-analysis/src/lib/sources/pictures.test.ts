import { afterAll, afterEach, expect, spyOn, test } from "bun:test";
import { download, findPictures, type Picture, picturesNamed, showsVariety, speciesOf } from "./pictures";

const network = spyOn(globalThis, "fetch");
afterEach(() => { network.mockReset(); });
afterAll(() => { network.mockRestore(); });

test("a picture is of the variety only when the plant and the whole variety name agree", () => {
  const grass = { latin: "Calamagrostis acutiflora", variety: "Karl Foerster" };
  expect(showsVariety("File:Calamagrostis x acutiflora 'Karl Foerster'.jpg", grass)).toBe(true);
  expect(showsVariety("File:Rosa 'Karl Foerster' 03.jpg", grass)).toBe(false);
  expect(showsVariety("File:Acer platanoides 'Pyramidale Nanum'.jpg", { latin: "Acer campestre", variety: "Nanum" })).toBe(false);
  expect(showsVariety("File:Nepeta racemosa 'Walker's Low'. Tuinreservaat.jpg", { latin: "Nepeta faassenii", variety: "Walker's Low" })).toBe(true);
});

test("the species is the name without the variety", () => {
  expect(speciesOf("Kocimiętka Faassena 'Walker's Low'")).toBe("Kocimiętka Faassena");
  expect(speciesOf("Trzmielina Fortune'a 'Emerald Gaiety'")).toBe("Trzmielina Fortune'a");
});

test("a variety without a picture gets one of the species, and a file without a license is not used", async () => {
  const info = (license: string) => [{ mime: "image/jpeg", thumburl: "https://thumb.wikimedia.org/x.jpg", descriptionurl: "https://commons.wikimedia.org/x", extmetadata: { Artist: { value: "<a>Jan &amp; Ewa</a>" }, LicenseShortName: { value: license } } }];
  network.mockImplementation((async (input: unknown) => {
    const url = new URL(String(input));
    if (url.searchParams.has("gsrsearch")) return Response.json({ query: { pages: [{ title: "File:Hosta 'Halcyon'.jpg", imageinfo: info("") }] } });
    if (url.hostname.startsWith("pl.")) return Response.json({ query: { redirects: [{ from: "Funkia", to: "Funkia (roślina)" }], pages: [{ title: "Funkia (roślina)", pageimage: "Hosta_1.jpg" }] } });
    return Response.json({ query: { pages: [{ title: "File:Hosta 1.jpg", imageinfo: info("CC0") }] } });
  }) as unknown as typeof fetch);
  const found = new Map<string, Picture | null>();
  await findPictures(["Funkia 'Halcyon'"], new Map([["Funkia 'Halcyon'", { latin: "Hosta", variety: "Halcyon" }]]), async (n, p) => { found.set(n, p); });
  expect(found.get("Funkia 'Halcyon'")).toMatchObject({ ofVariety: false, author: "Jan & Ewa", license: "CC0" });
});

test("a picture is downloaded only from Wikimedia", async () => {
  network.mockImplementation((async () => new Response(new Uint8Array([1]))) as unknown as typeof fetch);
  expect(await download("https://thumb.wikimedia.org/x.jpg")).toEqual(new Uint8Array([1]));
  expect(network.mock.lastCall?.[1]).toMatchObject({ redirect: "error" });
  network.mockImplementation((async () => new Response(new Uint8Array(5_000_001))) as unknown as typeof fetch);
  await expect(download("https://thumb.wikimedia.org/huge.jpg")).rejects.toThrow("za duże");
  expect(download("https://thumb.wikimedia.org.example.com/x.jpg")).rejects.toThrow("spoza Wikimedia");
});

test("a refusal that Commons sends with status 200 is a failure and not an empty list", async () => {
  network.mockImplementation((async () => Response.json({ error: { code: "cirrussearch-too-busy-error", info: "Search is currently too busy. Please try again later." } })) as unknown as typeof fetch);
  await expect(picturesNamed("Betula pendula")).rejects.toThrow("too busy");
  const reported: string[] = [];
  await findPictures(["Funkia"], new Map([["Funkia", { latin: "Hosta", variety: null }]]), async (n) => { reported.push(n); });
  expect(reported).toEqual([]);
});
