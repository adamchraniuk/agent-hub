import type { Rows } from "../../define";
import type { BUILDS } from "./builds";

export const ROWS: Rows<typeof BUILDS> = [
  { id: "swing-log-two-seats", pl: "Huśtawka z bali na dwa siedziska", en: "Log swing with two seats", style: "rustic", materials: ["wood"], width: 3.2, depth: 1.9, height: 2.2, build: "log-frame",
    description: "Swing frame of round honey-coloured pine logs, two crossed pairs of legs under one long log, with two red painted plank seats on natural ropes" },
  { id: "swing-canopy-sofa", pl: "Huśtawka ogrodowa z daszkiem", en: "Garden swing sofa with a canopy", style: "classic", materials: ["metal", "fabric"], width: 2.1, depth: 1.4, height: 1.85, build: "canopy-sofa",
    description: "Three-seat garden swing sofa in a dark grey bent steel frame, with a sage green cloth canopy with a cream scalloped edge and thick beige cushions" },
  { id: "swing-nest", pl: "Huśtawka bocianie gniazdo", en: "Nest swing", style: "children", materials: ["metal"], width: 2.6, depth: 1.8, height: 2.1, build: "nest-swing",
    description: "Children's nest swing: a round rope net in a padded yellow ring, one metre wide, on four dark ropes under a teal powder-coated steel frame" },
];
