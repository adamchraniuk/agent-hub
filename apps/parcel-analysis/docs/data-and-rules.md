# Demo plots, data sources and rules

## Demo plots

Four empty plots in Białystok with saved data, so that the demo works when a public service is down. The land register lists none of them as the property of a natural person, none has a building in the register, and each touches a road.

| Case | Plot | Size | Local plan | General plan | Skill |
|---|---|---|---|---|---|
| Wide, along a street | `206101_1.0013.366/46` | 1912 m² | no. 143, 1.3MN,U,ZP | 138SJ | semi-detached house |
| Narrow | `206101_1.0002.506/19` | 1226 m², about 20 × 60 m | no. 84, 1.8MN | 158SJ | detached house |
| Irregular | `206101_1.0018.71/6` | 3574 m² | no. 75 (amended), 4.8P,U | 67SP | small service building |
| No local plan | `206101_1.0014.1670/15` | 1529 m² | none | 23SJ, infill area 86OUZ | detached house, on assumptions |

- **366/46:** the local plan allows 30% coverage and the general plan 40%. The app reports the difference and does not decide which one applies.
- **71/6:** the resolution in force is an amendment. It points to the parking rates of the first resolution without repeating them, so the rate stays a gap. A building line also ends inside the plot.
- **1670/15:** the building register shows nothing, while the photo shows garden sheds. The current use is a gap to verify.

The saved resolutions leave out the annexes, because those name private persons who objected to a plan.

## Data sources

| Data | Source |
|---|---|
| Parcel geometry by id or point | ULDK, `https://uldk.gugik.gov.pl/` |
| Neighbours, buildings | EGiB WFS, `https://mapy.geoportal.gov.pl/wss/service/PZGIK/EGIB/WFS/UslugaZbiorcza` |
| Zones, building lines, plan outlines | City ArcGIS, `https://services6.arcgis.com/jN5LJsqeW33UjdlH/arcgis/rest/services/Plany_zagospodarowania/FeatureServer` (4, 2, 0) |
| Land use | Same server, `Użytki_gruntowe/FeatureServer/0` |
| General plan zones, resolution links | Rejestr Urbanistyczny WFS, `https://rejestr-urbanistyczny.gov.pl/uslugi-sieciowe/app-pog/wfs` and `app-mpzp/wfs` |
| Drawings of local plans | GeoTIFF files of the municipalities, found through `RysunekAktuPlanowaniaPrzestrzennego` in the same register. Only the part around the plot is downloaded |
| Resolution text | PDFs at `https://dokumenty.um.bialystok.pl/urbapp/` |
| Terrain height | `https://services.gugik.gov.pl/nmt/` |
| Orthophoto | Geoportal map tiles, `https://mapy.geoportal.gov.pl/wss/service/PZGIK/ORTO/WMTS/HighResolution`, turned into the system of the plot. Then the WMS `HighResolution` and `StandardResolution`, which are slower |
| Plant pictures | The photo chosen for the species, by an admin or by us, with its page on Wikimedia Commons. Without one: Wikimedia Commons (by variety), then Polish and English Wikipedia (by species). Kept in `.local/cache/plants` with author and license |

Traps found while checking:

- Compute in EPSG:2179. In EPSG:2180 areas here come out about 0.07% too large.
- EGiB WFS uses northing, easting. The planning register uses easting, northing.
- The planning register returns 10 features per page, and general plan results include neighbouring gminas.
- Drafts are mixed with plans in force. Filter by status.
- For plans in the register, `obowiazujeOd` can be the upload date, not the date the plan took effect.
- The city layer lists fewer plans in force than the register, so check both.
- The height service can return 0.0 on failure. Treat it as an error.
- Do not fetch or store owner data or the address layer's resident counts.

The terms of use of the city services were not found. Check them before you publish an app that uses them.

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
