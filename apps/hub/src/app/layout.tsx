import type { Metadata } from "next";
import { languageOf, sayIn } from "language";
import { LanguageProvider } from "language/react";
import { headers } from "next/headers";
import type { ReactNode } from "react";
import { Nav } from "@/components/Nav";
import { WhoProvider } from "@/components/Who";
import { auth } from "@/lib/access";
import "agent-graph/style.css";
import "./globals.css";

export async function generateMetadata(): Promise<Metadata> {
  return { title: "Agent Hub", description: sayIn(languageOf(await headers()))("Jeden czat i jeden panel dla wszystkich agentów", "One chat and one panel for all agents") };
}

export default async function RootLayout({ children }: { children: ReactNode }) {
  const sent = await headers();
  const who = await auth().identify(sent).catch(() => null);
  const language = languageOf(sent);
  return (
    <html lang={language}>
      <body>
        <LanguageProvider language={language}><WhoProvider who={who && { name: who.name, role: who.role }}>
          <Nav login={auth().origin} home={`http://${sent.get("host")}`} />
          {children}
        </WhoProvider></LanguageProvider>
      </body>
    </html>
  );
}
