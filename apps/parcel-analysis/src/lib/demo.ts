export const DEMO_PARCELS = [
  { id: "326201_1.2010.9/36", title: { pl: "Szeroka, przy ulicy", en: "Wide, by a street" }, skill: "semi-detached-house" },
  { id: "326201_1.4119.16/9", title: { pl: "Wąska", en: "Narrow" }, skill: "detached-house" },
  { id: "326201_1.4209.93/7", title: { pl: "Nieregularna, usługowa", en: "Irregular, for services" }, skill: "small-service" },
  { id: "326201_1.4114.111/4", title: { pl: "Bez planu miejscowego", en: "Without a local plan" }, skill: "detached-house" },
] as const;

/** The plot beside the narrow one. Saved too, to show a site of two plots. */
export const DEMO_BESIDE = "326201_1.4119.16/10";

export const fixtureName = (id: string) => id.replaceAll("/", "-");
/** Every act in a provincial gazette is called akt.pdf, so the name takes the year and the number too. */
export const resolutionName = (url: string) => new URL(url).pathname.replace(/\.pdf$/i, "").split("/").slice(-3).join("-").replace(/[^\w-]/g, "");
