import { say } from "language";

/** The reason of a cancelled task when the program closes, as opposed to the user pressing Stop. */
export const SHUTDOWN = "shutdown";
const lost = () => say("Praca została przerwana, bo program wykonujący zadania przestał działać. Nic nie ruszy samo.", "The work was interrupted, because the program that does the tasks stopped. Nothing will start by itself.");
const lostDecision = () => say("Praca została przerwana w trakcie wysyłania. Prośba mogła już dotrzeć do agenta, więc zapytaj go o nią, zanim wyślesz ją ponownie.", "The work was interrupted while it was being sent. The request may have reached the agent, so ask it before you send it again.");
export const interruptedText = (continuing: boolean) => (continuing ? lostDecision() : lost());
