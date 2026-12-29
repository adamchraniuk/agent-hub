"use client";

import type { LayerGroup, Map as LeafletMap } from "leaflet";
import { useSay } from "language/react";
import { type FormEvent, useEffect, useRef, useState } from "react";
import type { Point } from "@/lib/geo/polygon";
import { project } from "@/lib/geo/projection";
import type { Located } from "@/lib/locate";
import type { ParcelCard } from "@/lib/types";
import { api, type AppState } from "./api";

type Place = Located["places"][number];
export interface MapStart {
  at: Point | null;
  zoom: number;
}
interface Props {
  start: MapStart;
  /** The open plot, to start the map from it. */
  card?: ParcelCard;
  busy: boolean;
  parcels: AppState["parcels"];
  onPick: (id: string) => void;
}

const POLAND: [[number, number], [number, number]] = [[49, 14.1], [54.9, 24.2]];
/** From this zoom the outlines of plots are visible. */
const PLOTS_FROM = 16;
const PHOTO = "https://mapy.geoportal.gov.pl/wss/service/PZGIK/ORTO/WMS/StandardResolution";
const latLng = ([lng, lat]: Point): [number, number] => [lat, lng];

export function MapPicker({ start, card, busy, parcels, onPick }: Props) {
  const say = useSay();
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<LeafletMap | null>(null);
  const drawn = useRef<LayerGroup | null>(null);
  const [ready, setReady] = useState(false);
  const [text, setText] = useState("");
  const [searching, setSearching] = useState(false);
  const [message, setMessage] = useState(start.at ? say("Kliknij swoją działkę.", "Click your plot.") : say("Wpisz adres albo przybliż mapę i kliknij działkę.", "Type an address, or zoom in and click a plot."));
  const [places, setPlaces] = useState<Place[]>([]);
  const [marked, setMarked] = useState<Place | null>(null);
  const [area, setArea] = useState<Located["area"]>(null);
  const asked = useRef(0);
  /** A click already shows the place, so the map stays where it is. */
  const clicked = useRef(false);

  /** Only the last question counts, because answers can come back in another order. */
  const ask = async (work: () => Promise<() => void>) => {
    const own = ++asked.current;
    setSearching(true);
    clicked.current = false;
    setPlaces([]);
    setMarked(null);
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
  const click = useRef<(at: Point) => void>(() => {});
  click.current = (at) => {
    if (busy) return;
    if (map.current!.getZoom() < PLOTS_FROM - 1) return void map.current!.setView(latLng(at), Math.min(PLOTS_FROM + 1, map.current!.getZoom() + 4));
    void ask(async () => { const place = await api.parcelAt(at[0], at[1]); clicked.current = true; return () => setMarked(place); });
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
      if (!marked || !map.current) return;
      const shape = L.polygon(marked.outline.map((r) => r.map(latLng)), { color: "#d62828", weight: 4, fillOpacity: 0.12 }).addTo(drawn.current!);
      const bounds = shape.getBounds();
      if (!clicked.current && (!map.current.getBounds().contains(bounds) || map.current.getZoom() < PLOTS_FROM)) map.current.fitBounds(bounds.pad(0.6), { maxZoom: 19 });
    });
  }, [marked, ready]);

  useEffect(() => { if (ready && area) map.current?.setView(latLng(area.at), area.zoom); }, [area, ready]);

  const search = (e: FormEvent) => {
    e.preventDefault();
    if (text.trim().length < 3) return setMessage(say("Wpisz adres z miejscowością, współrzędne albo obręb i numer działki.", "Type an address with the town, coordinates, or the precinct and number of the plot."));
    void ask(async () => {
      const found = await api.find(text.trim());
      return () => {
        if (found.places.length === 1) return setMarked(found.places[0]!);
        setPlaces(found.places);
        setArea(found.area);
        setMessage(found.places.length ? say("Pasuje kilka działek. Wybierz jedną:", "Several plots match. Choose one:") : `${found.problem} ${found.area ? say(`Pokazuję: ${found.area.label}. Kliknij swoją działkę.`, `The map shows: ${found.area.label}. Click your plot.`) : say("Podaj adres z miejscowością, współrzędne albo obręb i numer działki.", "Give an address with the town, coordinates, or the precinct and number of the plot.")}`);
      };
    });
  };

  return (
    <section className="pick" aria-label={say("Wybór działki", "Choice of a plot")}>
      <form role="search" onSubmit={search}>
        <input aria-label={say("Adres, współrzędne albo numer działki", "Address, coordinates or plot number")} placeholder={say("Adres, współrzędne albo numer działki", "Address, coordinates or plot number")} maxLength={200} value={text} onChange={(e) => setText(e.target.value)} />
        <button type="submit" className="primary" disabled={searching}>{searching ? say("Szukam…", "Searching…") : say("Znajdź", "Find")}</button>
      </form>
      <div ref={box} className="map" data-testid="map" />
      <div>
        <div className="pick-bar">
          {marked
            ? <><p role="status"><strong>{say("Działka", "Plot")} {marked.id}</strong><small>{marked.label === marked.where ? "" : `${marked.label} · `}{marked.where}</small></p>
              <button type="button" className="primary" disabled={busy} onClick={() => onPick(marked.id)}>{busy ? say("Pobieram dane…", "Loading data…") : say("Analizuj tę działkę", "Analyse this plot")}</button></>
            : <><p role="status">{message}</p>{places.map((p) => <button type="button" key={p.id} onClick={() => setMarked(p)}>{p.label}</button>)}</>}
        </div>
        {parcels.length > 0 && !marked && <details className="pick-saved"><summary>{say("Przykładowe działki", "Example plots")}</summary><div className="row">{parcels.map((p) => <button type="button" key={p.id} disabled={busy} onClick={() => onPick(p.id)}>{p.title} <small>{p.id}</small></button>)}</div></details>}
      </div>
    </section>
  );
}
