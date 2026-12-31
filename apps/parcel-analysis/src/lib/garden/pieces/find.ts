import type { Both } from "language";
import type { Material, Piece, PieceSet, Style } from "./piece";

export const SET_NAMES: Record<PieceSet, Both> = {
  swing: { pl: "Huśtawki", en: "Swings" }, compost: { pl: "Kompostowniki", en: "Compost bins" }, shed: { pl: "Domki narzędziowe", en: "Sheds" }, gazebo: { pl: "Altany i pergole", en: "Gazebos and pergolas" },
  carport: { pl: "Wiaty na auto", en: "Carports" }, dining: { pl: "Stoły z krzesłami", en: "Dining sets" }, lounge: { pl: "Kanapy i zestawy wypoczynkowe", en: "Sofas and lounge sets" }, lounger: { pl: "Leżaki", en: "Loungers" },
  bench: { pl: "Ławki", en: "Benches" }, hammock: { pl: "Hamaki", en: "Hammocks" }, grill: { pl: "Grille i kuchnie", en: "Grills and kitchens" }, firepit: { pl: "Paleniska", en: "Fire pits" },
  trampoline: { pl: "Trampoliny", en: "Trampolines" }, sandbox: { pl: "Piaskownice", en: "Sandpits" }, planter: { pl: "Donice i skrzynie", en: "Planters" }, "rain-barrel": { pl: "Zbiorniki na deszczówkę", en: "Rain barrels" },
};
export const STYLE_NAMES: Record<Style, Both> = {
  classic: { pl: "Klasyczny", en: "Classic" }, modern: { pl: "Nowoczesny", en: "Modern" }, rustic: { pl: "Rustykalny", en: "Rustic" }, industrial: { pl: "Metalowy, loftowy", en: "Metal, industrial" }, natural: { pl: "Naturalny", en: "Natural" }, children: { pl: "Dla dzieci", en: "For children" },
};
export const MATERIAL_NAMES: Record<Material, Both> = {
  wood: { pl: "Drewno", en: "Wood" }, metal: { pl: "Metal", en: "Metal" }, stone: { pl: "Kamień", en: "Stone" }, brick: { pl: "Cegła", en: "Brick" }, concrete: { pl: "Beton", en: "Concrete" }, plastic: { pl: "Tworzywo", en: "Plastic" }, rattan: { pl: "Rattan", en: "Rattan" }, fabric: { pl: "Tkanina", en: "Fabric" }, glass: { pl: "Szkło", en: "Glass" },
};

export interface Wanted {
  set?: PieceSet;
  style?: Style;
  material?: Material;
  text?: string;
}

/** Letters as people type them in a search. */
export const plain = (text: string) => text.toLowerCase().replaceAll("ł", "l").normalize("NFD").replace(/\p{M}+/gu, "");

export function findPieces(pieces: Piece[], { set, style, material, text = "" }: Wanted): Piece[] {
  const words = plain(text).split(/\s+/).filter(Boolean);
  return pieces.filter((p) => {
    if ((set && p.set !== set) || (style && p.style !== style) || (material && !p.materials.includes(material))) return false;
    const name = plain(`${p.name.pl} ${p.name.en}`);
    return words.every((w) => name.includes(w));
  });
}
