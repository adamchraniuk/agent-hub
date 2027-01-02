export type Clock = () => Date;

export const SETTINGS = Symbol("SETTINGS");
export const CLOCK = Symbol("CLOCK");
/** A `ModelCall` that waits for a place, or null without a model. */
export const MODEL = Symbol("MODEL");
/** The app's part of the shared Postgres. */
export const DATABASE = Symbol("DATABASE");
/** The `AuditLog` of the whole system, with the name of this app. */
export const AUDIT = Symbol("AUDIT");
/** The client of the login service that the whole system shares. */
export const AUTH = Symbol("AUTH");
