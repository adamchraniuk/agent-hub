export type Env = Record<string, string | undefined>;
export type Clock = () => Date;

export const ENV = Symbol("ENV");
export const CLOCK = Symbol("CLOCK");
/** The app's part of the shared Postgres. One pool of connections for all stores. */
export const DATABASE = Symbol("DATABASE");
/** A `ResolvedModel`: the chat model, or the reason why there is none. */
export const CHAT_MODEL = Symbol("CHAT_MODEL");
/** The client of the login service that the whole system shares. */
export const AUTH = Symbol("AUTH");
