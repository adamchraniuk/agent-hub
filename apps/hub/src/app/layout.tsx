import type { Metadata } from "next";
import { languageOf, sayIn } from "language";
import { LanguageProvider } from "language/react";
import { cookies, headers } from "next/headers";
import type { ReactNode } from "react";
import { modeOf } from "ui";
import { Nav } from "@/components/Nav";
import { ThingsProvider } from "@/components/Things";
import { WhoProvider } from "@/components/Who";
import { LIST_COOKIE, SHELL } from "@/components/places";
import { auth } from "@/lib/access";
import "ui/style.css";
import "@fontsource-variable/newsreader/opsz.css";
import "agent-graph/style.css";
import "./globals.css";
import "./chat.css";
import "./side.css";
import "./window.css";
import "ui/paper.css";
import "./trail.css";
import "pc-drawing/style.css";
import "./builds.css";
import "./desk.css";
import "./shop.css";
import "./text.css";

export async function generateMetadata(): Promise<Metadata> {
  return { title: "Agent Hub", description: sayIn(languageOf(await headers()))("Jeden czat i jeden panel dla wszystkich agentów", "One chat and one panel for all agents") };
}

export default async function RootLayout({ children }: { children: ReactNode }) {
  const sent = await headers();
  const who = await auth().identify(sent).catch(() => null);
  const language = languageOf(sent);
  return (
    <html lang={language} data-mode={modeOf(sent)}>
      <body>
        <LanguageProvider language={language}><WhoProvider who={who && { id: who.id, guests: who.guests, name: who.name, role: who.role }}>
          <ThingsProvider><div id={SHELL} className="shell">
            <Nav login={auth().origin} home={`http://${sent.get("host")}`} mode={modeOf(sent)} folded={(await cookies()).get(LIST_COOKIE)?.value === "folded"} />
            <div className="page">{children}</div>
          </div></ThingsProvider>
        </WhoProvider></LanguageProvider>
      </body>
    </html>
  );
}
