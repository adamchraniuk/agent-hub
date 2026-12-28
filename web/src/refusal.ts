import type { ToolRefusal } from "../../shared/types.ts";

// Mirrors parseRefusal in api/src/backoffice/refusal.ts: the AI SDK passes `String(error)` to the UI,
// so a refusal arrives as "ToolRefusal: " followed by its JSON.
const REFUSAL_PREFIX = "ToolRefusal: ";

export function parseRefusal(errorText: string | undefined): ToolRefusal | undefined {
  const text = errorText?.startsWith(REFUSAL_PREFIX)
    ? errorText.slice(REFUSAL_PREFIX.length)
    : errorText;
  try {
    const value: unknown = JSON.parse(text ?? "");
    if (value && typeof value === "object" && "code" in value && "message" in value) {
      const { code, message } = value as ToolRefusal;
      if (typeof code === "string" && typeof message === "string") return { code, message };
    }
  } catch {
    return undefined;
  }
  return undefined;
}
