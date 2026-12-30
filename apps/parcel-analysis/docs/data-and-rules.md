# Demo plots, data sources and rules

## Demo plots

Four plots in Szczecin with saved data, so that the demo works when a public service is down. None has a building in the register, and each touches a road.

| Case | Plot | Size | Local plan | General plan | Skill |
|---|---|---|---|---|---|
| Wide, along a street | `326201_1.2010.9/36` | 2390 m² | no. 0790, 1MN | 4SJ | semi-detached house, garden |
| Narrow | `326201_1.4119.16/9` | 1039 m², about 21 × 50 m | no. 0770, 3MNW | 765SJ | detached house |
| Irregular | `326201_1.4209.93/7` | 3290 m² | no. 0727, D.W.1602.U,MN | 562SJ | small service building |
| No local plan | `326201_1.4114.111/4` | 1490 m² | none | 764SJ, infill area 147OUZ | detached house, on assumptions |

- **All three with a plan:** the city shows its zones and building lines only on drawings. A model read them once, and the reading is saved with the plot (`.plan.json`), so the app asks the user to compare it with the drawing.
- **16/9:** the local plan allows a height of 7.5 m and the general plan 8 m. The app reports the difference and does not decide which one applies.
- **93/7:** the zone has the letters U and MN, but the resolution allows a flat only together with services, and none in the strip that separates the cemetery. The app offers houses there and asks the user to check the form of the building. The plans also differ: floor area ratio 0.8 and 1.4, height 12.5 m and 12 m.
- **111/4:** without a local plan the values come from the general plan, and the parking rate stays a gap.

`bun run fixtures` fetches the plots again. It keeps saved resolutions and readings of drawings; delete a `.plan.json` to have that drawing read by a model again.

The saved resolutions leave out the annexes, because those name private persons who objected to a plan.

## Data sources

| Data | Source |
|---|---|
| Parcel geometry by id or point | ULDK, `https://uldk.gugik.gov.pl/` |
| Neighbours, buildings | EGiB WFS, `https://mapy.geoportal.gov.pl/wss/service/PZGIK/EGIB/WFS/UslugaZbiorcza` |
| Zones and building lines, only in the city of Białystok | City ArcGIS, `https://services6.arcgis.com/jN5LJsqeW33UjdlH/arcgis/rest/services/Plany_zagospodarowania/FeatureServer` (4, 2). Everywhere else a model reads them from the drawing of the plan |
| Land use | EGiB WFS, the same as for neighbours. In Białystok the city server, `Użytki_gruntowe/FeatureServer/0` |
| General plan zones, resolution links | Rejestr Urbanistyczny WFS, `https://rejestr-urbanistyczny.gov.pl/uslugi-sieciowe/app-pog/wfs` and `app-mpzp/wfs` |
| Drawings of local plans | GeoTIFF files of the municipalities, found through `RysunekAktuPlanowaniaPrzestrzennego` in the same register, for Szczecin at `https://mpzp.um.szczecin.pl`. Only the part around the plot is downloaded |
| Resolution text | The PDF that the planning register links to, for Szczecin in the gazette of the province, `https://e-dziennik.szczecin.uw.gov.pl` |
| Terrain height | `https://services.gugik.gov.pl/nmt/` |
| Orthophoto | Geoportal map tiles, `https://mapy.geoportal.gov.pl/wss/service/PZGIK/ORTO/WMTS/HighResolution`, turned into the system of the plot. Then the WMS `HighResolution` and `StandardResolution`, which are slower |
| Plant pictures | The photo chosen for the species, by an admin or by us, with its page on Wikimedia Commons. Without one: Wikimedia Commons (by variety), then Polish and English Wikipedia (by species). Kept in `.local/cache/plants` with author and license |

Traps found while checking:

- Compute in the PL-2000 zone of the plot (EPSG:2176 for Szczecin). In EPSG:2180 areas there come out about 0.09% too large.
- EGiB WFS uses northing, easting. The planning register uses easting, northing.
- The planning register returns 10 features per page, and general plan results include neighbouring gminas.
- Drafts are mixed with plans in force. Filter by status.
- For plans in the register, `obowiazujeOd` can be the upload date, not the date the plan took effect.
- The city layer of Białystok lists fewer plans in force than the register, so check both.
- For an older plan the register can link to a whole issue of the gazette, with other resolutions in it.
- A resolution can give parking as "1 mp/50 m²", which is 20 spaces per 1000 m².
- The height service can return 0.0 on failure. Treat it as an error.
- Do not fetch or store owner data or the address layer's resident counts.

The terms of use of the city services of Białystok and of the plan drawings of Szczecin were not found. Check them before you publish an app that uses them.

## Rules

Three levels, and a lower level can never loosen a higher one:

1. **Law**, in code, with paragraph numbers. Regulation Dz.U. 2026 poz. 1579, in force since 2026-12-01.
2. **Zoning plan**, per parcel, confirmed by the user.
3. **Company standards**, in the skill's `rules.json`, built from rule types that the code knows.

Legal rules checked:

| Paragraph | Subject | Values |
|---|---|---|
| § 11 | Building to boundary | wall 3 m, wall with window or door 4 m, eaves or terrace 1.5 m; not required towards road land |
| § 16 | Parking | to windows 7 m up to 10 spaces, 10 m above; to boundary 3 m and 6 m |
| § 20 | Waste | 10 m to windows and doors, 3 m to boundary |
| § 32 | Green area | only for the building types it names; otherwise the plan value applies |

The values were read in the text of the regulation.

Fire safety, sunlight, utilities and everything else are listed as "not checked". The app says "meets the checked rules", never "compliant with the law".
