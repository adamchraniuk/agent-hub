import { headers } from "next/headers";
import { Editor } from "@/components/Editor";
import { PlotsApp } from "@/components/PlotsApp";
import { hubOrigin } from "@/lib/server/hub";
import type { Asked } from "./projects/shown";
import "./projects/projects.css";

export default async function Page({ searchParams }: Asked) {
  // The address of the hub is read at each visit, not when the app is built.
  await headers();
  const { embed, ...asked } = await searchParams;
  if (embed !== "app") return <Editor hub={hubOrigin()} />;
  const first = Object.fromEntries(Object.entries(asked).filter((one): one is [string, string] => typeof one[1] === "string" && !!one[1]));
  return <PlotsApp hub={hubOrigin()} first={first} />;
}
