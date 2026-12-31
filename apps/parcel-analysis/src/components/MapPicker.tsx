"use client";

import type { LayerGroup, Map as LeafletMap } from "leaflet";
import { useSay } from "language/react";
import { Icon } from "ui/react";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { area, type Point } from "@/lib/geo/polygon";
import { project, projectPolygon, surveyCrs, translate } from "@/lib/geo/projection";
import type { Located } from "@/lib/locate";
import { plotNumbers } from "@/lib/parcelId";
import { MAX_PLOTS } from "@/lib/site";
import type { ParcelCard } from "@/lib/types";
import { api, type AppState, num } from "./api";

type Place = Located["places"][number];
export interface MapStart {
  at: Point | null;
  zoom: number;
}
interface Props {
  start: MapStart;
  /** The open plot, to start the map from it. */
  card?: ParcelCard;
  /** The map changes the plots of the open site, instead of opening another plot. */
  site?: boolean;
  busy: boolean;
  parcels: AppState["parcels"];
  /** The main plot first. */
  onPick: (ids: string[]) => void;
}

const POLAND: [[number, number], [number, number]] = [[49, 14.1], [54.9, 24.2]];
/** From this zoom the outlines of plots are visible. */
const PLOTS_FROM = 16;
const PHOTO = "https://mapy.geoportal.gov.pl/wss/service/PZGIK/ORTO/WMS/StandardResolution";
/** The plots of the open site as the map shows them. */
const placesOf = (card: ParcelCard): Place[] => card.plots.map((p) => ({ id: p.id, label: "", where: "", outline: projectPolygon(translate(p.polygon, card.origin), card.crs, "EPSG:4326") }));
const areaOf = ({ outline }: Place) => area(projectPolygon(outline, "EPSG:4326", surveyCrs(outline[0]![0]![0])));
const latLng = ([lng, lat]: Point): [number, number] => [lat, lng];

export function MapPicker({ start, card, site = false, busy, parcels, onPick }: Props) {
  const say = useSay();
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<LeafletMap | null>(null);
  const drawn = useRef<LayerGroup | null>(null);
  const [ready, setReady] = useState(false);
  const [text, setText] = useState("");
  const [searching, setSearching] = useState(false);
  const [message, setMessage] = useState(site ? say("Klikaj działki, które należą do terenu. Drugie kliknięcie odznacza.", "Click the plots that belong to the site. A second click unmarks one.") : start.at ? say("Kliknij swoją działkę.", "Click your plot.") : say("Wpisz adres albo przybliż mapę i kliknij działkę.", "Type an address, or zoom in and click a plot."));
  const [places, setPlaces] = useState<Place[]>([]);
  const [several, setSeveral] = useState(site);
  const [marked, setMarked] = useState<Place[]>(() => (site && card ? placesOf(card) : []));
  const [place, setArea] = useState<Located["area"]>(null);
  const asked = useRef(0);
  /** A click already shows the place, so the map stays where it is. */
  const clicked = useRef(false);

  /** Only the last question counts, because answers can come back in another order. */
  const ask = async (work: () => Promise<() => void>) => {
    const own = ++asked.current;
    setSearching(true);
    clicked.current = false;
    setPlaces([]);
    if (!several) setMarked([]);
    setMessage(say("Szukam działki…", "Looking for the plot…"));
    try {
      const show = await work();
      if (own === asked.current) show();
    } catch (e) {
      if (own === asked.current) setMessage(e instanceof Error ? e.message : String(e));
    } finally {
      if (own === asked.current) setSearching(false);
    }
  };
  /** `again`: marking a marked plot takes it out. */
  const mark = (found: Place, again = false) => {
    setPlaces([]);
    if (!several) return setMarked([found]);
    setMessage("");
    const has = marked.some((p) => p.id === found.id);
    if (has && again) return unmark(found.id);
    if (has) return setMessage(say("Ta działka jest już zaznaczona.", "This plot is already marked."));
    if (marked.length >= MAX_PLOTS) return setMessage(say(`Teren może mieć najwyżej ${MAX_PLOTS} działek.`, `A site can have at most ${MAX_PLOTS} plots.`));
    setMarked([...marked, found]);
  };
  const unmark = (id: string) => {
    if (site && id === marked[0]?.id) return setMessage(say("To główna działka projektu i nie można jej odłączyć.", "This is the main plot of the project, and it cannot be taken out."));
    setMarked(marked.filter((p) => p.id !== id));
  };
  const shown = useRef(mark);
  shown.current = mark;
  const click = useRef<(at: Point) => void>(() => {});
  click.current = (at) => {
    if (busy) return;
    if (map.current!.getZoom() < PLOTS_FROM - 1) return void map.current!.setView(latLng(at), Math.min(PLOTS_FROM + 1, map.current!.getZoom() + 4));
    void ask(async () => { const place = await api.parcelAt(at[0], at[1]); clicked.current = true; return () => shown.current(place, true); });
  };

  useEffect(() => {
    let closed = false;
    void import("leaflet").then(({ default: L }) => {
      if (closed || !box.current) return;
      const m = L.map(box.current, { maxZoom: 20 });
      map.current = m;
      const again = ({ tile }: { tile: HTMLElement }) => {
        const image = tile as HTMLImageElement;
        if (image.dataset.again) return;
        image.dataset.again = "1";
        setTimeout(() => { image.src = `${image.src}${image.src.includes("?") ? "&" : "?"}again=1`; }, 800);
      };
      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: PLOTS_FROM - 1, attribution: "© OpenStreetMap" }).addTo(m);
      const near = { tileSize: 512, version: "1.1.1", minZoom: PLOTS_FROM, maxZoom: 20 };
      L.tileLayer.wms(PHOTO, { ...near, layers: "Raster", format: "image/jpeg", attribution: "GUGiK" }).on("tileerror", again).addTo(m);
      L.tileLayer.wms("https://integracja.gugik.gov.pl/cgi-bin/KrajowaIntegracjaEwidencjiGruntow", { ...near, layers: "dzialki,numery_dzialek", format: "image/png", transparent: true }).on("tileerror", again).addTo(m);
      drawn.current = L.layerGroup().addTo(m);
      if (card) {
        const ring = card.polygon[0]!.map((p) => latLng(project([p[0] + card.origin[0], p[1] + card.origin[1]], card.crs, "EPSG:4326")));
        m.fitBounds(L.polygon(ring, { color: "#fff", weight: 2, dashArray: "6 5", fill: false }).addTo(m).getBounds().pad(1));
      } else if (start.at) m.setView(latLng(start.at), start.zoom);
      else m.fitBounds(POLAND);
      m.on("click", ({ latlng }) => click.current([latlng.lng, latlng.lat]));
      setReady(true);
    });
    return () => {
      closed = true;
      map.current?.remove();
      map.current = null;
    };
  }, []);

  useEffect(() => {
    if (!ready) return;
    void import("leaflet").then(({ default: L }) => {
      drawn.current?.clearLayers();
      if (!marked.length || !map.current) return;
      const shapes = marked.map((p) => L.polygon(p.outline.map((r) => r.map(latLng)), { color: "#0f6b4f", weight: 4, fillOpacity: 0.12 }).addTo(drawn.current!));
      const bounds = shapes.at(-1)!.getBounds();
      if (!clicked.current && (!map.current.getBounds().contains(bounds) || map.current.getZoom() < PLOTS_FROM)) map.current.fitBounds(bounds.pad(0.6), { maxZoom: 19 });
    });
  }, [marked, ready]);

  useEffect(() => { if (ready && place) map.current?.setView(latLng(place.at), place.zoom); }, [place, ready]);

  const search = (e: FormEvent) => {
    e.preventDefault();
    if (text.trim().length < 3) return setMessage(say("Wpisz adres z miejscowością, współrzędne albo obręb i numer działki.", "Type an address with the town, coordinates, or the precinct and number of the plot."));
    void ask(async () => {
      const found = await api.find(text.trim());
      return () => {
        if (found.together) {
          setSeveral(true);
          setMessage("");
          return setMarked((now) => [...now, ...found.places.filter((p) => !now.some(({ id }) => id === p.id))].slice(0, MAX_PLOTS));
        }
        if (found.places.length === 1) return shown.current(found.places[0]!);
        setPlaces(found.places);
        setArea(found.area);
        setMessage(found.places.length ? say("Pasuje kilka działek. Wybierz jedną:", "Several plots match. Choose one:") : `${found.problem} ${found.area ? say(`Pokazuję: ${found.area.label}. Kliknij swoją działkę.`, `The map shows: ${found.area.label}. Click your plot.`) : say("Podaj adres z miejscowością, współrzędne albo obręb i numer działki.", "Give an address with the town, coordinates, or the precinct and number of the plot.")}`);
      };
    });
  };

  const one = marked[0];
  const numbers = plotNumbers(marked.map((p) => p.id));
  const unchanged = card?.plots.map((p) => p.id).join() === marked.map((p) => p.id).join();
  return (
    <section className="pick" aria-label={say("Wybór działki", "Choice of a plot")}>
      <form role="search" onSubmit={search}>
        <input aria-label={say("Adres, współrzędne albo numer działki", "Address, coordinates or plot number")} placeholder={say("Adres, współrzędne albo numer działki", "Address, coordinates or plot number")} maxLength={200} value={text} onChange={(e) => setText(e.target.value)} />
        <button type="submit" className="main" disabled={searching}>{searching ? say("Szukam…", "Searching…") : say("Znajdź", "Find")}</button>
        {!site && <label className="several"><input type="checkbox" checked={several} onChange={(e) => { setSeveral(e.target.checked); setMessage(e.target.checked ? say("Klikaj działki, które należą do terenu. Drugie kliknięcie odznacza.", "Click the plots that belong to the site. A second click unmarks one.") : say("Kliknij swoją działkę.", "Click your plot.")); if (!e.target.checked) setMarked(marked.slice(0, 1)); }} /> {say("Kilka działek", "Several plots")}</label>}
      </form>
      <div ref={box} className="map" data-testid="map" />
      <div>
        <div className="pick-bar">
          {several && marked.length > 0
            ? <><div><p role="status"><strong>{say("Zaznaczone", "Marked")}: {num(marked.reduce((sum, p) => sum + areaOf(p), 0), 0)} m²</strong><small>{message || (marked.length > 1 ? say("Policzę je jako jeden teren inwestycji. Nie sprawdzam, czyje są.", "They will count as one building site. Who owns them is not checked.") : say("Kliknij następną działkę terenu.", "Click the next plot of the site."))}</small></p>
              <ul className="marked">{marked.map((p, i) => <li key={p.id}>{site && !i ? <span>{numbers[i]} <small>{say("główna", "main")}</small></span> : <button type="button" className="s" disabled={busy} aria-label={say(`Odznacz ${numbers[i]}`, `Unmark ${numbers[i]}`)} onClick={() => unmark(p.id)}>{numbers[i]} <Icon name="close" /></button>}</li>)}</ul></div>
              {places.map((p) => <button type="button" key={p.id} onClick={() => mark(p)}>{p.label}</button>)}
              <button type="button" className="main" disabled={busy || searching || (site && unchanged)} onClick={() => onPick(marked.map((p) => p.id))}>{busy ? say("Pobieram dane…", "Loading data…") : site ? say(`Zapisz teren (działki: ${marked.length})`, `Save the site (plots: ${marked.length})`) : marked.length > 1 ? say(`Analizuj jako jeden teren (działki: ${marked.length})`, `Analyse as one site (plots: ${marked.length})`) : say("Analizuj tę działkę", "Analyse this plot")}</button></>
            : one
            ? <><p role="status"><strong>{say("Działka", "Plot")} {one.id}</strong><small>{one.label === one.where ? "" : `${one.label} · `}{one.where}</small></p>
              <button type="button" className="main" disabled={busy} onClick={() => onPick([one.id])}>{busy ? say("Pobieram dane…", "Loading data…") : say("Analizuj tę działkę", "Analyse this plot")}</button></>
            : <><p role="status">{message}</p>{places.map((p) => <button type="button" key={p.id} onClick={() => mark(p)}>{p.label}</button>)}</>}
        </div>
        {parcels.length > 0 && !marked.length && <details className="more pick-saved"><summary>{say("Przykładowe działki", "Example plots")}</summary><div className="row">{parcels.map((p) => <button type="button" key={p.id} disabled={busy} onClick={() => onPick([p.id])}>{p.title} <small>{p.id}</small></button>)}</div></details>}
      </div>
    </section>
  );
}
