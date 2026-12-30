import { z } from "zod";
import { MAX_BODY, MAX_SUBJECT } from "../../../shared/types.ts";
import { listQuery } from "../invoices/schema.ts";

export const messagesQuery = listQuery.pick({ company: true, month: true });
export type MessagesQuery = z.infer<typeof messagesQuery>;

const revision = z.int().min(1);
export const editing = z.object({ subject: z.string().trim().min(1).max(MAX_SUBJECT).regex(/^[^\r\n]*$/), body: z.string().trim().min(1).max(MAX_BODY), revision });
export type Editing = z.infer<typeof editing>;

export const sending = z.object({ revision });
export type Sending = z.infer<typeof sending>;
