import { say } from "language";
import type { WrongLight } from "@/lib/garden/light";
import type { Note } from "@/lib/rules/marks";
import { num } from "./api";

export const lightText = (w: WrongLight) =>
  w.has === "shade" ? say(`Za ciemno: około ${num(w.hours, 0)} h słońca w czerwcu.`, `Too dark: about ${num(w.hours, 0)} h of sun in June.`)
  : w.has === "half" ? say(`Półcień, około ${num(w.hours, 0)} h słońca w czerwcu.`, `Half shade, about ${num(w.hours, 0)} h of sun in June.`)
  : say(`Za dużo słońca: około ${num(w.hours, 0)} h w czerwcu.`, `Too much sun: about ${num(w.hours, 0)} h in June.`);

export const lightNotes = (misplaced: WrongLight[]): Note[] =>
  [...new Set(misplaced.map((w) => w.id))].map((id) => ({
    id: `light-${id}`, title: "Rośliny a słońce", source: "dane o gatunkach", status: "verify", elements: [id],
    detail: misplaced.filter((w) => w.id === id).map((w) => `${w.name}: ${lightText(w)}`).join(" "),
  }));
