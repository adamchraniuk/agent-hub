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

export const MESSAGES: Record<Language, Messages> = {
  pl: {
    badSetting: (variable, example) => `Ustaw ${variable} w pliku .env jako dostawca:model, np. ${example}.`,
    unknownProvider: (variable, known) => `Nieznany dostawca w ${variable}. Dostępne: ${known}.`,
    noKey: (key) => `Brakuje ${key} w pliku .env.`,
    badFormat: "Model odpowiedział w złym formacie.",
    noAnswer: "Model nie odpowiedział. Sprawdź klucz, limit i połączenie, a potem spróbuj ponownie.",
    claudeCode: {
      "not-installed": "Nie znaleziono programu claude. Zainstaluj Claude Code i zaloguj się.",
      timeout: "Claude Code nie odpowiedział na czas.",
      limit: "Limit subskrypcji Claude jest wyczerpany. Spróbuj później.",
      unreadable: "Claude Code nie zwrócił odpowiedzi. Sprawdź, czy jesteś zalogowany.",
      failed: "Claude Code zgłosił błąd. Sprawdź logowanie i spróbuj ponownie.",
    },
  },
  en: {
    badSetting: (variable, example) => `Set ${variable} in .env as provider:model, for example ${example}.`,
    unknownProvider: (variable, known) => `Unknown provider in ${variable}. Use one of: ${known}.`,
    noKey: (key) => `${key} is not set in .env.`,
    badFormat: "The model answered in the wrong format.",
    noAnswer: "The model did not answer. Check the key, the limit and the connection, then try again.",
    claudeCode: {
      "not-installed": "The claude program was not found. Install Claude Code and log in.",
      timeout: "Claude Code did not answer in time.",
      limit: "The limit of the Claude subscription is used up. Try again later.",
      unreadable: "Claude Code gave no answer. Check that you are logged in.",
      failed: "Claude Code reported an error. Check the login and try again.",
    },
  },
};
