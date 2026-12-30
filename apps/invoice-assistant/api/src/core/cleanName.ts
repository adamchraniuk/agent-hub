const MAX_NAME = 120;
/** A text from an Invoice stays in one line, so it cannot look like a part of the prompt. */
export const cleanName = (text: string) => text.replace(/[<>*\s]+/g, " ").trim().slice(0, MAX_NAME);
