import type { ModelCall, ModelRequest } from "agent-models";
import { hashText, stableJson } from "evals/server";
import { inLanguage } from "language/server";
import { LANGUAGES } from "language";
import { z } from "zod";
import { writeFromPassages } from "../agent/contents.ts";
import { readQuestion } from "../agent/question.ts";
import { writeAnswer } from "../agent/write.ts";
import { writeLetter } from "../messages/letter.ts";

/** Changes with the words or the form of any prompt of a conversation, and not with what it is about. */
export async function talkPromptsHash(): Promise<string> {
  const asked: { system: string; form: unknown }[] = [];
  const listen = (async ({ system, schema }: ModelRequest<unknown>) => {
    asked.push({ system, form: z.toJSONSchema(schema) });
    return { value: {}, usage: { input: 0, output: 0 } };
  }) as unknown as ModelCall;
  const nobody = { today: "", companies: [], months: [], invoices: [], previous: null };
  await readQuestion(listen, "", { ...nobody, sent: null });
  await readQuestion(listen, "", { ...nobody, sent: [] });
  for (const language of LANGUAGES) {
    await writeAnswer(listen, "", "", language, []);
    for (const earlier of [null, { subject: "", body: "", own: [], dropped: 0 }]) await inLanguage(language, () => writeLetter(listen, { message: "", matters: "", earlier }, language, []));
    await inLanguage(language, () => writeFromPassages(listen, "", [], () => "", language, []));
  }
  return hashText(stableJson(asked));
}
