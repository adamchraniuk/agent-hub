import type { Metadata } from "next";
import { languageOf, sayIn } from "language";
import { LanguageProvider } from "language/react";
import { headers } from "next/headers";
import type { ReactNode } from "react";
import { modeOf } from "ui";
import "ui/style.css";
import "ui/paper.css";
import "./globals.css";

export async function generateMetadata(): Promise<Metadata> {
  const say = sayIn(languageOf(await headers()));
  return { title: say("Asystent faktur", "Invoice assistant"), description: say("Faktury firm biura rachunkowego w jednym miejscu", "Invoices of an accounting office's companies in one place") };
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
