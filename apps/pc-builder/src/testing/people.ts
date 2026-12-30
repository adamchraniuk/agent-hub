import type { Auth } from "auth-client";

const holder = globalThis as { pcAuth?: Auth };
/** Every request of the test comes from somebody with an account. */
export const signedIn = ({ viaHub = false } = {}) => { holder.pcAuth = { require: async () => ({ id: "ola", role: "user", name: "Ola", guests: [], viaHub }) } as unknown as Auth; };
export const signedOut = () => { delete holder.pcAuth; };
