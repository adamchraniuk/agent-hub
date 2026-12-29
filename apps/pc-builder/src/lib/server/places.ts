import { createPlaces, limitsFrom, PlaceRefused } from "agent-models/places";
import { say } from "language";
import type { ModelCall } from "../agent/model";
import { Busy } from "./respond";

const places = createPlaces("pc-builder", limitsFrom(process.env, { calls: 2, people: 10, perPerson: 1 }));

/** Every call uses the owner's limit or money, so only a few run at a time and the rest wait. */
export const gated = (call: ModelCall): ModelCall => (input) => places.run(() => call(input), { signal: input.signal });

export async function forPerson<T>(id: string, work: () => Promise<T>): Promise<T> {
  try {
    return await places.forPerson(id, work);
  } catch (error) {
    if (!(error instanceof PlaceRefused)) throw error;
    throw new Busy(error.reason === "person" ? say("Agent już pracuje. Poczekaj, aż skończy.", "The agent is already working. Wait until it is done.") : say("Z agenta korzysta teraz wiele osób i kolejka jest pełna. Spróbuj ponownie za kilka minut.", "Many people are using the agent now and the queue is full. Try again in a few minutes."));
  }
}
