/** The reason of a cancelled task when the program closes, as opposed to the user pressing Stop. */
export const SHUTDOWN = "shutdown";
const LOST = "Praca została przerwana, bo program wykonujący zadania przestał działać. Nic nie ruszy samo.";
const LOST_DECISION = "Praca została przerwana w trakcie wysyłania. Prośba mogła już dotrzeć do agenta, więc zapytaj go o nią, zanim wyślesz ją ponownie.";
export const interruptedText = (continuing: boolean) => (continuing ? LOST_DECISION : LOST);
