import { createPlaces, limitsFrom } from "agent-models/places";

/** Two answers for one person: whoever stops one and asks again must not be refused before the first has ended. */
export const LIMITS = limitsFrom(process.env, { calls: 4, people: 20, perPerson: 2 });

/** One queue for every model call of the API: the chat, the cartridge hint, the judge, rule suggestions and scenario runs. */
export const places = createPlaces("northdesk", LIMITS);
