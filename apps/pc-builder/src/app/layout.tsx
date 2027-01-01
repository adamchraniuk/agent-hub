import type { Metadata } from "next";
import { languageOf, sayIn } from "language";
import { LanguageProvider } from "language/react";
import { headers } from "next/headers";
import type { ReactNode } from "react";
import { modeOf } from "ui";
import "agent-graph/style.css";
import "ui/style.css";
import "pc-drawing/style.css";
import "./globals.css";

export async function generateMetadata(): Promise<Metadata> {
  const say = sayIn(languageOf(await headers()));
  return { title: say("Złóż komputer", "Build a computer"), description: say("Dobór części do komputera pod potrzeby i budżet", "Computer parts chosen for your needs and budget") };
}

export default async function RootLayout({ children }: { children: ReactNode }) {
  const sent = await headers();
  const language = languageOf(sent);
  return (
    <html lang={language} data-mode={modeOf(sent)}>
      <body><LanguageProvider language={language}>{children}</LanguageProvider></body>
    </html>
  );
}
