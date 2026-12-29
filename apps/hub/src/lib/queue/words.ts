import { say } from "language";

/** The reason of a cancelled task when the program closes, as opposed to the user pressing Stop. */
export const SHUTDOWN = "shutdown";
const lost = () => say("Praca została przerwana, bo program wykonujący zadania przestał działać. Nic nie ruszy samo.", "The work was interrupted, because the program that does the tasks stopped. Nothing will start by itself.");
const lostDecision = () => say("Praca została przerwana w trakcie wysyłania. Prośba mogła już dotrzeć do agenta, więc zapytaj go o nią, zanim wyślesz ją ponownie.", "The work was interrupted while it was being sent. The request may have reached the agent, so ask it before you send it again.");
export const timeUpText = (minutes: number, continuing: boolean) => (continuing
  ? say(`Agent nie skończył w ciągu ${minutes} min, więc praca została przerwana. Prośba mogła już do niego dotrzeć, więc zapytaj go o nią, zanim wyślesz ją ponownie.`, `The agent did not finish within ${minutes} min, so the work was stopped. The request may have reached it, so ask it before you send it again.`)
  : say(`Praca trwała dłużej niż ${minutes} min i została przerwana. Spróbuj ponownie albo poproś o mniej naraz.`, `The work took longer than ${minutes} min and was stopped. Try again, or ask for less at once.`));
export const interruptedText = (continuing: boolean) => (continuing ? lostDecision() : lost());
