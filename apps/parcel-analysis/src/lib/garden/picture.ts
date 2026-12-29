import type { LayoutElement } from "../types";
import { speciesOf } from "./catalogue";
import { formOf, lookOf, type Moment } from "./growth";
import { plantList } from "./plants";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const THINGS: Partial<Record<LayoutElement["kind"], string>> = {
  terrace: "terrace", path: "paved path", drive: "paved drive", parking: "parking space", carport: "carport", gazebo: "wooden gazebo", shed: "garden shed", hedge: "hedge", water: "pond",
};

/** The words sent with the view. The view decides where things stand, the words say what they are. */
export function pictureText(elements: LayoutElement[], { month, hour, years }: Moment): string {
  const things = [...new Set(elements.flatMap((e) => (e.kind === "furniture" ? [e.item && e.item !== "other" ? e.item.replace("-", " ") : "garden furniture"] : THINGS[e.kind] ? [THINGS[e.kind]!] : [])))];
  const trees = new Set(elements.filter((e) => e.kind === "tree").flatMap((e) => (e.plants ?? []).map((p) => p.name)));
  const plants = plantList(elements).slice(0, 25).map((p) => {
    const species = speciesOf(p.name);
    const look = lookOf(p.name, month, formOf(p, trees.has(p.name)));
    const state = look.gone ? "died back for the winter" : look.blooming ? "in flower" : look.bare ? "without leaves" : "in leaf";
    return `- ${species ? `${species.latin} (${species.name.en})` : p.name.replace(/[\r\n<>]/g, " ")}, grown height ${p.height} m, ${species ? state : "as usual for the month"}`;
  });
  return `Turn the attached view of a garden, made by a simple 3D program, into a photorealistic photograph.
Keep the camera, the framing and the place, size and outline of every object exactly as in the view. Do not add, move, remove or merge anything. Only make materials, plants and light real.

Place: a house garden in Poland. Time: ${MONTHS[month - 1]}, about ${Math.floor(hour)}:00, with the shadows falling as in the view. The plants are ${years < 1 ? "freshly planted and small" : `${Math.round(years)} years after planting`}, in the size shown.
Things in the garden: ${things.join(", ") || "lawn and plants"}. Everything not covered is mown lawn.
Plants:
${plants.join("\n") || "- none yet"}

No text, no people, no animals, no cars that are not in the view.`;
}
