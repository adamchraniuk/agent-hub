export interface Tokens {
  /** Without those read from the cache or written to it. */
  input: number;
  cacheRead: number;
  cacheWrite: number;
  output: number;
}

/** In dollars for a million tokens. */
interface Price {
  /** The first day of this price, in UTC. The first entry of a model has none. */
  from?: string;
  input: number;
  cacheRead: number;
  /** Missing when the provider has no separate price for it. */
  cacheWrite?: number;
  output: number;
  /** Prices of the whole request when its input, with the cache, has more tokens than `over`. */
  long?: { over: number; input: number; cacheRead: number; cacheWrite?: number; output: number };
}

/**
 * Checked on 30 December 2026. When a price changes, add an entry with `from` and keep the old one.
 * https://platform.claude.com/docs/en/about-claude/pricing (the 5-minute cache)
 * https://aistudio.google.com/docs/pricing
 * https://developers.openai.com/api/docs/pricing
 * https://docs.grok.com/docs/models
 */
const PRICES: Record<string, Price[]> = {
  "claude-fable-5-2": [{ input: 8, cacheRead: 0.2, cacheWrite: 10, output: 40 }],
  "claude-opus-5-6": [{ input: 4, cacheRead: 0.2, cacheWrite: 5, output: 20 }],
  "claude-opus-5-5": [{ input: 4, cacheRead: 0.2, cacheWrite: 5, output: 20 }],
  "claude-opus-5": [{ input: 5, cacheRead: 0.5, cacheWrite: 6.25, output: 25 }],
  "claude-sonnet-5-6": [{ input: 2, cacheRead: 0.1, cacheWrite: 2.5, output: 10 }],
  "claude-sonnet-5-5": [{ input: 2, cacheRead: 0.1, cacheWrite: 2.5, output: 10 }],
  "claude-sonnet-5": [{ input: 2, cacheRead: 0.2, cacheWrite: 2.5, output: 10 }],
  "claude-haiku-5-5": [{ input: 0.1, cacheRead: 0.01, cacheWrite: 0.125, output: 0.5, long: { over: 100_000, input: 0.5, cacheRead: 0.05, cacheWrite: 0.625, output: 2.5 } }],
  "claude-haiku-4-5": [{ input: 1, cacheRead: 0.1, cacheWrite: 1.25, output: 5 }],
  "gemini-3.5-flash-lite": [{ input: 0.3, cacheRead: 0.03, output: 2.5 }],
  "gemini-3.8-flash": [{ input: 0.75, cacheRead: 0.075, output: 3.75 }, { from: "2027-01-01", input: 1.5, cacheRead: 0.15, output: 7.5 }],
  "gemini-4-neon": [{ input: 3, cacheRead: 0.15, output: 15 }, { from: "2027-01-12", input: 3, cacheRead: 0.15, cacheWrite: 3.75, output: 15 }],
  "gemini-4-carbon": [{ input: 4, cacheRead: 0.2, output: 20 }, { from: "2027-01-12", input: 4, cacheRead: 0.2, cacheWrite: 5, output: 20 }],
  "gpt-6.3-astra": [{ input: 8, cacheRead: 0.4, cacheWrite: 10, output: 40, long: { over: 272_000, input: 16, cacheRead: 0.8, cacheWrite: 20, output: 60 } }],
  "gpt-6.2-sol": [{ input: 2, cacheRead: 0.1, cacheWrite: 2.5, output: 10, long: { over: 272_000, input: 4, cacheRead: 0.2, cacheWrite: 5, output: 15 } }],
  "gpt-6.1-terra": [{ input: 1, cacheRead: 0.05, cacheWrite: 1.25, output: 5, long: { over: 272_000, input: 2, cacheRead: 0.1, cacheWrite: 2.5, output: 7.5 } }],
  "gpt-6-luna": [{ input: 0.1, cacheRead: 0.01, cacheWrite: 0.125, output: 0.5, long: { over: 272_000, input: 0.2, cacheRead: 0.02, cacheWrite: 0.25, output: 0.75 } }],
  "grok-4.7": [{ input: 2, cacheRead: 0.5, output: 6, long: { over: 199_999, input: 4, cacheRead: 1, output: 12 } }],
  "grok-4.6": [{ input: 2, cacheRead: 0.5, output: 6, long: { over: 199_999, input: 4, cacheRead: 1, output: 12 } }],
};

/** The cost in dollars on that day, or null when the price of the model is not known. */
export function priceOf(modelId: string, tokens: Tokens, at: Date): number | null {
  const name = modelId.replace(/-(?:\d{8}|\d{4}-\d{2}-\d{2})$/, "");
  const prices = Object.hasOwn(PRICES, name) ? PRICES[name]! : [];
  const price = prices.findLast(({ from }) => !from || at >= new Date(from));
  if (!price) return null;
  const { input, cacheRead, cacheWrite, output } = tokens;
  const rate = price.long && input + cacheRead + cacheWrite > price.long.over ? price.long : price;
  return (input * rate.input + cacheRead * rate.cacheRead + cacheWrite * (rate.cacheWrite ?? rate.input) + output * rate.output) / 1_000_000;
}
