import { createPlaces, limitsFrom } from "agent-models/places";

/** One queue for every model call of the API, whoever asks. */
export const places = createPlaces("invoices", limitsFrom(process.env, { calls: 2, people: 20, perPerson: 2 }));
