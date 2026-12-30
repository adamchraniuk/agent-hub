import { z } from "zod";
import { SOURCES } from "../../../shared/types.ts";

export const fileQuery = z.object({ name: z.string().trim().min(1).max(255) });
export type FileQuery = z.infer<typeof fileQuery>;

export const sourceParam = z.object({ source: z.enum(SOURCES) });
export type SourceParam = z.infer<typeof sourceParam>;
