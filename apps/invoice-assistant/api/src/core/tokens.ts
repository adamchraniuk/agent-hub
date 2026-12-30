export type Clock = () => Date;

export const SETTINGS = Symbol("SETTINGS");
export const CLOCK = Symbol("CLOCK");
/** The app's part of the shared Postgres. */
export const DATABASE = Symbol("DATABASE");
/** The client of the login service that the whole system shares. */
export const AUTH = Symbol("AUTH");
