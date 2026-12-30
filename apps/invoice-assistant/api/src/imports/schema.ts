import { z } from "zod";
import { MAX_NAME, SOURCES } from "../../../shared/types.ts";
import { cleanName } from "../core/cleanName.ts";

export const fileQuery = z.object({ name: z.string().trim().min(1).max(255) });
export type FileQuery = z.infer<typeof fileQuery>;

export const sourceParam = z.object({ source: z.enum(SOURCES) });
export type SourceParam = z.infer<typeof sourceParam>;

/** The name goes to a model among the names of the Companies, so it is cleaned like the others that come from documents. */
export const joining = z.object({ side: z.enum(["seller", "buyer"]), name: z.string().max(MAX_NAME).transform(cleanName).pipe(z.string().min(1)), taxId: z.string().max(50) });
export type Joining = z.infer<typeof joining>;
