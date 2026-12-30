import { generateImage } from "ai";
import { ModelFailure, ModelUnavailable, resolveImageModel, takesSeveralPictures } from "agent-models";
import { say, spoken } from "language";
import { trackedImage } from "model-usage";
import { allowance } from "../garden/allowance";
import { pictureText } from "../garden/picture";
import type { Moment } from "../garden/growth";
import { isJpeg } from "../sources/orthophoto";
import { asTask, turn } from "./gate";
import { owner } from "./owner";
import { loadProject } from "./service";
import { plantPictures } from "./pictures";
import { withCatalogue } from "./store";

const WAIT_MS = 180_000;
const spec = () => process.env.IMAGE_MODEL?.trim() ?? "";
const isFake = () => spec() === "fake:demo";
const limit = () => Number(process.env.IMAGE_DAILY_LIMIT) || 10;

const holder = globalThis as { gardenPictures?: ReturnType<typeof allowance> };
const pictures = () => (holder.gardenPictures ??= allowance(limit));
const model = () => trackedImage(resolveImageModel(spec(), { env: process.env, language: spoken() }), { app: "parcel", model: spec(), purpose: "picture" });

export class PictureLimit extends ModelFailure {}

/** Whether pictures can be made here. Without a model the person takes the view and the text to a chat of their own. */
export function pictureStatus(): { ready: boolean; name: string } {
  if (isFake()) return { ready: true, name: "test" };
  try {
    model();
    return { ready: true, name: spec() };
  } catch {
    return { ready: false, name: "" };
  }
}

export const RATIOS = ["1:1", "4:3", "3:4", "16:9", "9:16", "3:2", "2:3"] as const;

/** The sheet that shows what the plants look like, and the names of those that have a photo there. */
export interface Board {
  image: Uint8Array;
  photos: string[];
}

async function make(text: string, images: Uint8Array[], ratio: (typeof RATIOS)[number], stop: AbortSignal): Promise<{ image: Uint8Array; type: string }> {
  if (isFake()) return { image: images[0]!, type: "image/jpeg" };
  try {
    const { image } = await generateImage({
      model: model(), prompt: { text, images }, aspectRatio: spec().startsWith("google:") ? ratio : undefined, maxRetries: 0, abortSignal: stop,
    });
    if (!/^image\/(png|jpeg|webp)$/.test(image.mediaType)) throw new Error(`The model returned ${image.mediaType}`);
    return { image: image.uint8Array, type: image.mediaType };
  } catch (error) {
    console.error(error);
    throw new ModelFailure(say("Model nie zrobił obrazu. Spróbuj ponownie albo pobierz widok i opis.", "The model did not make the picture. Try again, or download the view and the text."));
  }
}

export async function gardenPicture(id: string, variant: number, moment: Moment, view: Uint8Array, board: Board | undefined, ratio: (typeof RATIOS)[number], signal?: AbortSignal): Promise<{ image: Uint8Array; type: string }> {
  if (!isJpeg(view) || (board && !isJpeg(board.image))) throw new ModelFailure(say("Widok ogrodu nie jest obrazem JPEG.", "The view of the garden is not a JPEG picture."));
  const layout = (await loadProject(id)).variants[variant]?.layout;
  if (!layout) throw new ModelFailure(say("Nie ma takiego wariantu ogrodu.", "There is no such garden variant."));
  if (!isFake() && !pictureStatus().ready) throw new ModelUnavailable(say("Tworzenie obrazów nie jest włączone.", "Making pictures is not switched on."));
  const used = board && (isFake() || (await takesSeveralPictures(model()))) ? board : undefined;
  const credits = used && (await plantPictures(used.photos)).found;
  const text = await withCatalogue(async () => pictureText(layout.elements, moment, credits));
  const made = await asTask(() => turn("large", signal, () => {
    const stop = AbortSignal.any([AbortSignal.timeout(WAIT_MS), ...(signal ? [signal] : [])]);
    return pictures().spend(owner(), stop, () => make(text, used ? [view, used.image] : [view], ratio, stop));
  }));
  if (!made) throw new PictureLimit(say(`Dzienny limit obrazów (${limit()}) jest wykorzystany. Możesz pobrać widok i opis.`, `The daily limit of pictures (${limit()}) is used up. You can download the view and the text.`));
  return made.value;
}
