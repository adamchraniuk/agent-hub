import type { Metadata } from "next";
import { languageOf, sayIn } from "language";
import { headers } from "next/headers";
import { SpeciesPage } from "@/components/SpeciesPage";
import { hubOrigin } from "@/lib/server/hub";
import "./species.css";

export async function generateMetadata(): Promise<Metadata> {
  return { title: sayIn(languageOf(await headers()))("Gatunki roślin", "Plant species") };
}

export default async function Page() {
  // The address of the hub is read at each visit, not when the app is built.
  await headers();
  return <SpeciesPage hub={hubOrigin()} />;
}
