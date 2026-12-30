import type { Invoice } from "../../../shared/types";
import { useAnswer } from "./useAnswer";

export const useInvoice = (id: string | null, version: number) => useAnswer<Invoice>(id && `invoices/${encodeURIComponent(id)}`, version);
