export const DEMO_PARCELS = [
  { id: "206101_1.0013.366/46", title: { pl: "Szeroka, przy ulicy", en: "Wide, by a street" }, skill: "semi-detached-house" },
  { id: "206101_1.0002.506/19", title: { pl: "Wąska", en: "Narrow" }, skill: "detached-house" },
  { id: "206101_1.0018.71/6", title: { pl: "Nieregularna, usługowa", en: "Irregular, for services" }, skill: "small-service" },
  { id: "206101_1.0014.1670/15", title: { pl: "Bez planu miejscowego", en: "Without a local plan" }, skill: "detached-house" },
] as const;

export const fixtureName = (id: string) => id.replaceAll("/", "-");
