import type { Metadata } from "next";
import { languageOf, sayIn } from "language";
import { LanguageProvider } from "language/react";
import { headers } from "next/headers";
import type { ReactNode } from "react";
import { modeOf } from "ui";
import "leaflet/dist/leaflet.css";
import "ui/style.css";
import "./globals.css";

export async function generateMetadata(): Promise<Metadata> {
  const say = sayIn(languageOf(await headers()));
  return { title: say("Karta działki", "Plot card"), description: say("Wymiary działki i wstępna aranżacja terenu", "Dimensions of a plot and a first layout of the site") };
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
