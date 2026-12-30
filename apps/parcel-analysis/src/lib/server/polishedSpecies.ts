import type { Photo } from "../garden/catalogue";
import { correctStarterSpecies, type StarterValues } from "./starterSpecies";

/** Species whose automatically found picture was an old plate, a fruit, a trunk or another variety, or that had none. The author and the licence are those on Commons. */
const PHOTOS: Record<string, Photo> = {
  apple: { path: "chosen-dc71409aa5ae4bc864619744.jpg", author: "Norbert Nagel", license: "CC BY-SA 4.0", page: "https://commons.wikimedia.org/wiki/File:Apple_tree_with_red-green_fruit_above_the_valley_near_Merano_-_2026-09-24_-_DSC00214.jpg" },
  barberry: { path: "chosen-f3c8fafd573437347f97b9be.jpg", author: "Katrin Schneider / korina.info", license: "CC BY-SA 4.0", page: "https://commons.wikimedia.org/wiki/File:Korina_2013-05-06_Berberis_thunbergii.jpg" },
  yew: { path: "chosen-8a0905c0e285647dcff01cfd.jpg", author: "Mykola Swarnyk", license: "CC BY-SA 3.0", page: "https://commons.wikimedia.org/wiki/File:Taxus_baccata_Lviv.JPG" },
  lavender: { path: "chosen-32f764963c502f9f4f426300.jpg", author: "Niepokój Zbigniew", license: "CC BY-SA 4.0", page: "https://commons.wikimedia.org/wiki/File:Lawenda._Lawenda_w%C4%85skolistna._Lawenda_lekarska._(Lavandula_angustifolia)_01.jpg" },
  cranesbill: { path: "chosen-d68ecc9592add456de2a3f94.jpg", author: "GT1976", license: "CC BY-SA 4.0", page: "https://commons.wikimedia.org/wiki/File:2018-05-13_(129)_Geranium_macrorrhizum_(Rock_Crane%27s-bill)_at_Bichlh%C3%A4usl_in_Frankenfels,_Austria.jpg" },
  fern: { path: "chosen-fd36c61ef7abe491fe5e570f.jpg", author: "Agnieszka Kwiecień, Nova", license: "CC BY-SA 4.0", page: "https://commons.wikimedia.org/wiki/File:Dryopteris_filix-mas_Nerecznica_samcza_Rezerwat_przyrody_%C5%81azy_2022-06-20_02.jpg" },
  rose: { path: "chosen-bdc4ab34cb049e3294ee6159.jpg", author: "Shuvaev", license: "CC BY 4.0", page: "https://commons.wikimedia.org/wiki/File:Rosa_%27The_Fairy%27,_Tallinn_Botanic_Garden_02.jpg" },
  astilbe: { path: "chosen-0302b38be13fe6da88799bbc.jpg", author: "Kor!An (Андрей Корзун)", license: "CC BY-SA 3.0", page: "https://commons.wikimedia.org/wiki/File:Astilbe_%27Rheinland%27_01.JPG" },
  thuja: { path: "chosen-0c7ca522d73aa43ca9036d13.jpg", author: "Photo by David J. Stang", license: "CC BY-SA 4.0", page: "https://commons.wikimedia.org/wiki/File:Thuja_occidentalis_Smaragd_1zz.jpg" },
  euonymus: { path: "chosen-9b4bcd9cc532148dcee8d9f7.jpg", author: "Qwert1234", license: "Public domain", page: "https://commons.wikimedia.org/wiki/File:Euonymus_fortunei_5.JPG" },
  ninebark: { path: "chosen-e91ea29e525a115dc12bb9b1.jpg", author: "Сергей Андреевич Федоров", license: "CC BY-SA 4.0", page: "https://commons.wikimedia.org/wiki/File:Amber_jubilee_physocarpus_opulifolius.jpg" },
  birch: { path: "chosen-301e7730fbdf76c7fb7513ea.jpg", author: "Percita at Flickr", license: "CC BY-SA 2.0", page: "https://commons.wikimedia.org/wiki/File:Betula_pendula_Finland.jpg" },
  hornbeam: { path: "chosen-08576b688265f4269914d463.jpg", author: "Willow", license: "CC BY 2.5", page: "https://commons.wikimedia.org/wiki/File:Carpinus_betulus_-_Hunsr%C3%BCck_001.jpg" },
  heather: { path: "chosen-dcafadd0cb096b772bb5889a.jpg", author: "Aqwis (Aqwis)", license: "CC BY-SA 3.0", page: "https://commons.wikimedia.org/wiki/File:CallunaVulgaris.jpg" },
  periwinkle: { path: "chosen-615d292f4b98c7b251a48982.jpg", author: "Ryan Kaldari", license: "Public domain", page: "https://commons.wikimedia.org/wiki/File:Vinca_minor_Nashville.jpg" },
  hydrangea: { path: "chosen-7559265ac59aa469a77d62c5.jpg", author: "Marc Ryckaert (MJJR)", license: "CC BY 2.5", page: "https://commons.wikimedia.org/wiki/File:Hydrangea_Macrophylla_03.jpg" },
  aster: { path: "chosen-5ba67c3b524f314774daba23.jpg", author: "Sten Porse", license: "CC BY-SA 3.0", page: "https://commons.wikimedia.org/wiki/File:Aster-dumosus.JPG" },
  daylily: { path: "chosen-f324ad939d3df80d126ea880.jpg", author: "Jerzy Opioła", license: "CC BY-SA 3.0", page: "https://commons.wikimedia.org/wiki/File:Hemerocallis_x_hybrida_a1.jpg" },
  maple: { path: "chosen-9e70a90b518c18a5a0a86618.jpg", author: "T. Kebert", license: "CC BY-SA 4.0", page: "https://commons.wikimedia.org/wiki/File:Acer_campestre_TK_2021-05-16_1.jpg" },
  "cherry-laurel": { path: "chosen-14c1e38262bf20c82dc32ae8.jpg", author: "Karduelis", license: "Public domain", page: "https://commons.wikimedia.org/wiki/File:Karayemi%C5%9F-8.jpg" },
  "blue-fescue": { path: "chosen-9ab3749edc406fcdaea3217c.jpg", author: "Jerzy Opioła", license: "CC BY-SA 4.0", page: "https://commons.wikimedia.org/wiki/File:Festuca_cinerea_BS25.jpg" },
};

const VALUES: Record<string, Partial<StarterValues>> = {
  "blue-fescue": { look: { shape: "tuft", settings: { blades: 36, bladeWidth: 0.003, arch: 0.6, plumes: 0, open: 1 } } },
  euonymus: { leaf_colour: "#5d8a42" },
};

/** A published migration, so it never changes. A correction is a new one. */
export const POLISHED_SPECIES = [...Object.entries(VALUES), ...Object.entries(PHOTOS).map(([id, photo]) => [id, { photo }] as const)].map(([id, values]) => correctStarterSpecies(id, values)).join("\n");
