import type { Auth, Identity } from "auth-client";
import { asPerson } from "@/lib/server/owner";

export const OLA: Identity = { id: "ola", role: "user", name: "Ola", guests: [], viaHub: false };
const holder = globalThis as { parcelAuth?: Auth };
/** Every request of the test comes from this person. */
export const signedInAs = (who: Identity) => { holder.parcelAuth = { require: async () => who, loginUrl: () => "" } as unknown as Auth; };
export const signedOut = () => { delete holder.parcelAuth; };

/** The same functions, called as Ola calls them. */
export const asOla = <T extends object>(functions: T): T =>
  new Proxy(functions, {
    get(target, name) {
      const value = Reflect.get(target, name) as unknown;
      return typeof value === "function" && !/^class\b/.test(String(value)) ? (...args: unknown[]) => asPerson(OLA.id, () => (value as (...a: unknown[]) => unknown)(...args)) : value;
    },
  });
