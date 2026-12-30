import { sayIn } from "language";
import type { Layout } from "../types";
import { poisonOf, type Poisonous, speciesOf } from "./catalogue";

/** Made from the plants that stand in the garden now, so a change by hand or by an admin cannot leave it false. */
export function poisonText({ about, elements }: Pick<Layout, "about" | "elements">): string {
  if (!about) return "";
  const tell = sayIn(about.language);
  const planted = elements.flatMap((e) => e.plants ?? []);
  return about.safeFor.map((whom) => {
    const those = (is: Poisonous) => [...new Set(planted.filter((p) => poisonOf(p, whom) === is).map((p) => (p.species && speciesOf(p)?.name[about.language]) || p.name))].join(", ");
    const to = whom === "pets" ? tell("dla zwierząt", "to pets") : tell("dla dzieci", "to children");
    const found = ([
      ["yes", tell(`Trujące ${to}`, `Poisonous ${to}`)],
      ["disputed", tell(`Źródła się różnią, czy trujące ${to} są`, `Sources disagree whether these are poisonous ${to}`)],
      ["unknown", tell(`Nie wiadomo, czy trujące ${to} są`, `Not known whether these are poisonous ${to}`)],
    ] as const).flatMap(([is, title]) => (those(is) ? [`${title}: ${those(is)}.`] : []));
    return found.join(" ") || tell(`Według naszych danych żadna z tych roślin nie jest trująca ${to}.`, `By our data none of these plants is poisonous ${to}.`);
  }).join(" ");
}

/** What a person reads about a layout. */
export const designText = (layout: Layout): string => [layout.rationale, poisonText(layout), layout.about?.notes].filter(Boolean).join(" ");
