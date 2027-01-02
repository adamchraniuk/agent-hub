import type { Metadata } from "next";
import { languageOf, sayIn } from "language";
import { headers } from "next/headers";
import { type Asked, shown } from "./shown";

export async function generateMetadata(): Promise<Metadata> {
  return { title: sayIn(languageOf(await headers()))("Projekty działek", "Plot projects") };
}

export default function Page(asked: Asked) {
  return shown("projects", asked);
}
