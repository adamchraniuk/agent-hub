import { strToU8, zipSync } from "fflate";
import type { Moment } from "@/lib/garden/growth";
import { FILES, pictureText } from "@/lib/garden/picture";
import type { LayoutElement } from "@/lib/types";
import type { PlantBoard } from "./plantBoard";

const bytesOf = async (url: string) => new Uint8Array(await (await fetch(url)).arrayBuffer());

/** Everything that a chat needs for a realistic picture, in one file. */
export async function gardenPackage(elements: LayoutElement[], moment: Moment, view: string, board: PlantBoard | null): Promise<Blob> {
  const zip = zipSync({
    [FILES.view]: [await bytesOf(view), { level: 0 }],
    ...(board && { [FILES.board]: [await bytesOf(board.url), { level: 0 }] as [Uint8Array, { level: 0 }] }),
    [FILES.text]: strToU8(pictureText(elements, moment, board?.photos)),
  });
  return new Blob([zip as BlobPart], { type: "application/zip" });
}
