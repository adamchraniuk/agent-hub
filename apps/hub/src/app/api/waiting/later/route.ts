import { say } from "language";
import { z } from "zod";
import { person } from "@/lib/access";
import { day } from "@/lib/agents/waiting";
import { WAITING_KINDS } from "@/lib/contract";
import { readBody, respond } from "@/lib/respond";
import { store } from "@/lib/store/db";
import { after, MAX_DAYS, polishDay } from "@/lib/waiting/later";

const mayBe = (until: string) => until > polishDay() && until <= after(polishDay(), MAX_DAYS);
const body = z.strictObject({
  things: z.array(z.strictObject({ kind: z.enum(WAITING_KINDS), id: z.string().min(1).max(500), many: z.number().int().positive().max(1_000_000) })).min(1).max(1000),
  /** The day on which they come back. Null brings them back now. */
  until: day.refine(mayBe, { error: () => say("Wybierz dzień od jutra, najdalej za rok.", "Choose a day from tomorrow, at most a year ahead.") }).nullable(),
});

/** Only the desk of this person changes. No agent is told. */
export const POST = (request: Request) => respond(request, async () => {
  const { id } = await person(request, "guest");
  const { things, until } = await readBody(request, body);
  await (until === null ? store().later.bringBack(id, things) : store().later.put(id, things, until));
  return {};
});
