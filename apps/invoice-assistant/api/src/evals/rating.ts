import type { Said } from "./talkChecks.ts";

export interface Rated {
  /** The messages of the person up to this answer. */
  asked: string[];
  said: Pick<Said, "texts" | "message">;
}

const quoted = (text: string) => text.trim().split("\n").map((line) => `> ${line}`.trimEnd()).join("\n");
const TICKS = ["Do wysłania", "Po poprawce", "Nie"].map((name) => `- [ ] ${name}`).join("\n");

/** A page for the person who reads the texts, so it is in Polish. It does not say which words are the program's, or that would be rated and not the text. */
export function ratingPage(texts: Rated[], { model, made }: { model: string; made: string }): string {
  return `${[
    `# Teksty do oceny: ${texts.length}`,
    `Model ${model}, ${made}. Dane są zmyślone, a dzień to 20 listopada 2026. Zaznacz jedno przy każdym tekście, wpisując \`x\` w nawias: \`[x]\`.`,
    ...texts.map(({ asked, said: { texts, message } }, at) => [
      `## ${at + 1}. ${message ? `Wiadomość do firmy ${message.company}` : "Odpowiedź"}`,
      `**${asked.length > 1 ? "Pytania po kolei" : "Pytanie"}:**`,
      asked.map((one) => `- ${one || "(sam plik)"}`).join("\n"),
      message ? `**Temat:** ${message.subject}\n\n${quoted(message.body)}` : quoted(texts.join("\n\n")),
      TICKS,
      "Co poprawić:",
    ].join("\n\n")),
  ].join("\n\n---\n\n")}\n`;
}
