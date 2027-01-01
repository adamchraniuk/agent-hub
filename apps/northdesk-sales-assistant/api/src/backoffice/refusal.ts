import { say } from "language";
import type { ToolRefusal } from "../../../shared/types.ts";

// A tool can only fail by throwing. The AI SDK hands the UI `String(error)` as the part's `errorText`,
// which is "ToolRefusal: " followed by the refusal as JSON: the UI parses it, the model reads the message.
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
  get proofRequired() {
    return say(
      "Nie udało się potwierdzić konta. Proszę podać adres e-mail zarejestrowany na koncie w Northdesk; sam NIP nie wystarcza.",
      "We could not confirm the account. Please give the e-mail address registered on the account at Northdesk; a tax ID (NIP) alone is not enough.",
    );
  },
  get unknownProduct() {
    return say(
      "Nie znaleźliśmy tego produktu w katalogu Northdesk.",
      "We did not find this product in Northdesk's catalogue.",
    );
  },
  get requestNotFound() {
    return say(
      "Nie znaleźliśmy prośby o zamówienie o tym numerze.",
      "We did not find an order request with this number.",
    );
  },
  get contactEmailRequired() {
    return say(
      "Proszę podać adres e-mail, na który możemy się skontaktować w sprawie tego zamówienia.",
      "Please give an e-mail address where we can contact you about this order.",
    );
  },
  get confirmationRequired() {
    return say(
      "Nie możemy jeszcze wysłać prośby na to konto. Proszę podać adres e-mail zarejestrowany na koncie w Northdesk albo potwierdzić, że zamawiają Państwo dla tej firmy.",
      "We cannot send the request to this account yet. Please give the e-mail address registered on the account at Northdesk, or confirm that you are ordering for this company.",
    );
  },
  get accountExists() {
    return say(
      "Ta firma ma już konto w Northdesk. Sprawdzimy je i wyślemy prośbę na to konto.",
      "This company already has an account at Northdesk. We will check it and send the request to that account.",
    );
  },
  get emailOfAnother() {
    return say(
      "Ten adres e-mail jest już zarejestrowany na koncie innej firmy w Northdesk. Proszę podać inny adres e-mail dla nowej firmy albo zamówić na tamto konto.",
      "This e-mail address is already registered on another company's account at Northdesk. Please give another e-mail address for the new company, or order on that account.",
    );
  },
  get companyNameExists() {
    return say(
      "Mamy już konto firmy o tej nazwie. Proszę potwierdzić, czy to Państwa firma, czy inna o tej samej nazwie.",
      "We already have an account for a company with this name. Please confirm whether it is your company or another one with the same name.",
    );
  },
  get invalidTaxId() {
    return say(
      "Proszę sprawdzić NIP firmy: powinien mieć 10 cyfr. Bez NIP-u wystawimy paragon zamiast faktury VAT.",
      "Please check the company's tax ID (NIP): it should have 10 digits. Without it we will issue a receipt instead of a VAT invoice.",
    );
  },
  get invalidPostalCode() {
    return say(
      "Proszę sprawdzić kod pocztowy adresu dostawy: powinien mieć postać 00-000.",
      "Please check the postal code of the delivery address: it should look like 00-000.",
    );
  },
  get accountAddressMissing() {
    return say(
      "Nie mamy adresu firmy, na który moglibyśmy wysłać tę prośbę. Proszę podać adres dostawy: ulicę z numerem, kod pocztowy i miasto.",
      "We do not have a company address where we could send this request. Please give a delivery address: street and number, postal code and city.",
    );
  },
  get amendmentEmpty() {
    return say(
      "Proszę podać produkty do dopisania do prośby albo nowy adres dostawy.",
      "Please give the products to add to the request, or a new delivery address.",
    );
  },
  get sameDelivery() {
    return say(
      "Ta prośba ma już ten adres dostawy.",
      "This request already has this delivery address.",
    );
  },
  get oneAccount() {
    return say(
      "Nie udało się ustalić, dla której firmy jest ta prośba. Proszę podać nazwę firmy i NIP.",
      "We could not work out which company this request is for. Please give the company's name and its tax ID (NIP).",
    );
  },
  get tooManyProofs() {
    return say(
      "Podano zbyt wiele różnych adresów e-mail, które nie pasują do konta. Prosimy spróbować ponownie za godzinę albo skontaktować się z działem sprzedaży.",
      "Too many different e-mail addresses that match no account were given. Please try again in an hour, or contact the sales team.",
    );
  },
  get requestProofRequired() {
    return say(
      "Nie udało się potwierdzić tej prośby. Proszę podać adres e-mail zarejestrowany na koncie w Northdesk albo ten, który podali Państwo przy jej wysyłaniu.",
      "We could not confirm this request. Please give the e-mail address registered on the account at Northdesk, or the one you gave when you sent it.",
    );
  },
};
