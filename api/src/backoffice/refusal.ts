import type { ToolRefusal } from "../../../shared/types.ts";

// A tool can only fail by throwing. The AI SDK hands the UI `String(error)` as the part's `errorText`,
// which is "ToolRefusal: " followed by the refusal as JSON: the UI parses it, the model reads the Polish text.
export const REFUSAL_PREFIX = "ToolRefusal: ";

export class Refusal extends Error {
  readonly refusal: ToolRefusal;

  constructor(code: ToolRefusal["code"], message: string) {
    super(JSON.stringify({ code, message } satisfies ToolRefusal));
    this.name = "ToolRefusal";
    this.refusal = { code, message };
  }
}

/** Reads a refusal from a tool part's `errorText` or from the thrown error's message. */
export function parseRefusal(errorText: string | undefined): ToolRefusal | undefined {
  const text = errorText?.startsWith(REFUSAL_PREFIX) ? errorText.slice(REFUSAL_PREFIX.length) : errorText;
  try {
    const value: unknown = JSON.parse(text ?? "");
    if (value && typeof value === "object" && "code" in value && "message" in value) {
      const { code, message } = value as ToolRefusal;
      if (typeof code === "string" && typeof message === "string") return { code, message };
    }
  } catch {
    return undefined;
  }
  return undefined;
}

export const MESSAGES = {
  proofRequired:
    "Nie udało się potwierdzić konta. Proszę podać adres e-mail zarejestrowany na koncie w Northdesk; sam NIP nie wystarcza.",
  unknownProduct: "Nie znaleźliśmy tego produktu w katalogu Northdesk.",
  requestNotFound: "Nie znaleźliśmy prośby o zamówienie o tym numerze.",
  contactEmailRequired: "Proszę podać adres e-mail, na który możemy się skontaktować w sprawie tego zamówienia.",
  confirmationRequired:
    "Nie możemy jeszcze wysłać prośby na to konto. Proszę podać adres e-mail zarejestrowany na koncie w Northdesk albo potwierdzić, że zamawiają Państwo dla tej firmy.",
  accountExists: "Ta firma ma już konto w Northdesk. Sprawdzimy je i wyślemy prośbę na to konto.",
  companyNameExists:
    "Mamy już konto firmy o tej nazwie. Proszę potwierdzić, czy to Państwa firma, czy inna o tej samej nazwie.",
  invalidTaxId: "Proszę sprawdzić NIP firmy: powinien mieć 10 cyfr. Bez NIP-u wystawimy paragon zamiast faktury VAT.",
  invalidPostalCode: "Proszę sprawdzić kod pocztowy adresu dostawy: powinien mieć postać 00-000.",
  accountAddressMissing:
    "Nie mamy adresu firmy, na który moglibyśmy wysłać tę prośbę. Proszę podać adres dostawy: ulicę z numerem, kod pocztowy i miasto.",
  amendmentEmpty: "Proszę podać produkty do dopisania do prośby albo nowy adres dostawy.",
  sameDelivery: "Ta prośba ma już ten adres dostawy.",
  oneAccount: "Nie udało się ustalić, dla której firmy jest ta prośba. Proszę podać nazwę firmy i NIP.",
  requestProofRequired:
    "Nie udało się potwierdzić tej prośby. Proszę podać adres e-mail zarejestrowany na koncie w Northdesk albo ten, który podali Państwo przy jej wysyłaniu.",
};
