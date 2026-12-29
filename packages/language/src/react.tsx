"use client";

import { createContext, type ReactNode, useContext, useMemo } from "react";
import { chooseLanguage } from "./browser";
import { type Language, LANGUAGES, type Say, sayIn } from "./index";

const Chosen = createContext<Language>("pl");

export const LanguageProvider = ({ language, children }: { language: Language; children: ReactNode }) => <Chosen.Provider value={language}>{children}</Chosen.Provider>;
export const useLanguage = (): Language => useContext(Chosen);
export function useSay(): Say {
  const language = useLanguage();
  return useMemo(() => sayIn(language), [language]);
}

const NAMES = { pl: "Polski", en: "English" } as const;
export function LanguageSwitch({ className }: { className?: string }) {
  const now = useLanguage();
  return (
    <span className={className} role="group" aria-label="Język / Language">
      {LANGUAGES.map((l) => <button type="button" key={l} lang={l} aria-label={NAMES[l]} aria-pressed={l === now} onClick={() => l !== now && chooseLanguage(l)}>{l.toUpperCase()}</button>)}
    </span>
  );
}
