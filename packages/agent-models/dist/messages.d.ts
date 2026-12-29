export type Language = "pl" | "en";
/** Why a call through the Claude Code login failed. */
export type ClaudeCodeProblem = "not-installed" | "timeout" | "limit" | "unreadable" | "failed";
interface Messages {
    badSetting: (variable: string, example: string) => string;
    unknownProvider: (variable: string, known: string) => string;
    noKey: (key: string) => string;
    badFormat: string;
    noAnswer: string;
    claudeCode: Record<ClaudeCodeProblem, string>;
}
export declare const MESSAGES: Record<Language, Messages>;
export {};
