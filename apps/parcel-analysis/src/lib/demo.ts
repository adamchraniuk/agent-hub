export const DEMO_PARCELS = [
  { id: "206101_1.0013.366/46", title: "Szeroka, przy ulicy", skill: "semi-detached-house" },
  { id: "206101_1.0002.506/19", title: "Wąska", skill: "detached-house" },
  { id: "206101_1.0018.71/6", title: "Nieregularna, usługowa", skill: "small-service" },
  { id: "206101_1.0014.1670/15", title: "Bez planu miejscowego", skill: "detached-house" },
] as const;

export const fixtureName = (id: string) => id.replaceAll("/", "-");
