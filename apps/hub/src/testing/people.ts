import type { Acting } from "../lib/contract";

export const OLA: Acting = { id: "ola", role: "user", headers: { authorization: "Bearer ola" } };
export const JAN: Acting = { id: "jan", role: "user", headers: { authorization: "Bearer jan" } };
export const BOSS: Acting = { id: "boss", role: "admin", headers: { authorization: "Bearer boss" } };
/** Tests of one turn need no login service: the owner is who the test says. */
export const asOla = async () => OLA;
