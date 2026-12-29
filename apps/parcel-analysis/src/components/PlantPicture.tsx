import { useSay } from "language/react";
import { useEffect, useRef, useState } from "react";
import { named } from "@/lib/names";
import type { PlantTotal } from "@/lib/garden/plants";
import type { PlantPhoto, PlantPictures } from "@/lib/server/pictures";
import { api, num } from "./api";

const ASK_AGAIN_MS = 3000;

export function usePictures(names: string[]): PlantPictures {
  const [pictures, setPictures] = useState<PlantPictures>({ found: {}, pending: [] });
  const key = JSON.stringify([...new Set(names)].slice(0, 50));
  useEffect(() => {
    const wanted = JSON.parse(key) as string[];
    if (!wanted.length) return;
    let open = true;
    let timer: ReturnType<typeof setTimeout>;
    const ask = async () => {
      const answer = await api.pictures(wanted).catch(() => null);
      if (!open) return;
      setPictures((before) => answer ?? { ...before, pending: [] });
      if (answer?.pending.length) timer = setTimeout(ask, ASK_AGAIN_MS);
    };
    void ask();
    return () => { open = false; clearTimeout(timer); };
  }, [key]);
  return pictures;
}

export function PlantPicture({ plant, picture, loading }: { plant: PlantTotal; picture: PlantPhoto | undefined; loading: boolean }) {
  const say = useSay();
  const box = useRef<HTMLDialogElement>(null);
  if (!picture) return <span className={loading ? "photo loading" : "photo"} role="img" aria-label={loading ? say("Szukam zdjęcia", "Looking for a picture") : say("Brak zdjęcia", "No picture")} title={loading ? say("Szukam zdjęcia", "Looking for a picture") : say("Brak wolnego zdjęcia", "No free picture")} />;
  const src = `/api/plant-pictures?name=${encodeURIComponent(plant.name)}`;
  return (
    <>
      <button type="button" className="photo" aria-label={say(`Powiększ: ${plant.name}`, `Enlarge: ${plant.name}`)} onClick={() => box.current?.showModal()}><img src={src} alt="" loading="lazy" /></button>
      <dialog ref={box} className="plant-dialog" aria-label={plant.name} onClick={(e) => e.target === e.currentTarget && box.current?.close()}>
        <img src={src} alt={plant.name} loading="lazy" />
        <div>
          <h3>{plant.name}</h3>
          <p>{plant.count} {say("szt., szerokość", "pcs, width")} {num(plant.spread, 1)} m, {say("wysokość", "height")} {num(plant.height, 1)} m<br />{plant.places.join(", ")}</p>
          {!picture.ofVariety && <p className="warn">{say("To zdjęcie tej rośliny, ale nie tej odmiany.", "This picture shows the plant, but not this variety.")}</p>}
          <p><small>{say("Fot.", "Photo:")} {named(picture.author)}, {picture.license}, <a href={picture.page} target="_blank" rel="noreferrer">Wikimedia Commons</a></small></p>
          <button type="button" autoFocus onClick={() => box.current?.close()}>{say("Zamknij", "Close")}</button>
        </div>
      </dialog>
    </>
  );
}
