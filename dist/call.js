import { generateText, NoObjectGeneratedError, Output } from "ai";
import { claudeCodeProblem } from "./claudeCode.js";
import { MESSAGES } from "./messages.js";
import { resolveModel } from "./models.js";
const API_TIMEOUT_MS = 120_000;
/** The model answered, but not in the agreed format. */
export class ModelFailure extends Error {
    usage;
    name = "ModelFailure";
    constructor(message, usage = { input: 0, output: 0 }, options) {
        super(message, options);
        this.usage = usage;
    }
}
/** The provider did not answer. The message is safe to show, details stay in `cause`. */
export class ProviderFailure extends Error {
    name = "ProviderFailure";
}
/** One question to the model, with an answer that fits the schema. */
export function modelCall(model, { language = "en", apiTimeoutMs = API_TIMEOUT_MS } = {}) {
    const say = MESSAGES[language];
    const ownTimeout = typeof model !== "string" && model.provider === "claude-code";
    return async ({ system, prompt, schema, images = [], signal }) => {
        const limits = [...(signal ? [signal] : []), ...(ownTimeout ? [] : [AbortSignal.timeout(apiTimeoutMs)])];
        try {
            const result = await generateText({
                model, system, output: Output.object({ schema }), maxRetries: 2,
                messages: [{ role: "user", content: [...images.map((image) => ({ type: "file", ...image })), { type: "text", text: prompt }] }],
                abortSignal: limits.length ? AbortSignal.any(limits) : undefined,
            });
            return { value: result.output, usage: { input: result.usage.inputTokens ?? 0, output: result.usage.outputTokens ?? 0 } };
        }
        catch (cause) {
            if (NoObjectGeneratedError.isInstance(cause))
                throw new ModelFailure(say.badFormat, { input: cause.usage?.inputTokens ?? 0, output: cause.usage?.outputTokens ?? 0 }, { cause });
            const problem = claudeCodeProblem(cause);
            throw new ProviderFailure(problem ? say.claudeCode[problem] : say.noAnswer, { cause });
        }
    };
}
/** `resolveModel` and `modelCall` in one step. */
export const resolveCall = (spec, options) => modelCall(resolveModel(spec, options), options);
