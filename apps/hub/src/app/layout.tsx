import type { Metadata } from "next";
import { headers } from "next/headers";
import type { ReactNode } from "react";
import { Nav } from "@/components/Nav";
import { WhoProvider } from "@/components/Who";
import { auth } from "@/lib/access";
import "agent-graph/style.css";
import "./globals.css";

export const metadata: Metadata = { title: "Agent Hub", description: "Jeden czat i jeden panel dla wszystkich agentów" };

export default async function RootLayout({ children }: { children: ReactNode }) {
  const sent = await headers();
  const who = await auth().identify(sent).catch(() => null);
  return (
    <html lang="pl">
      <body>
        <WhoProvider who={who && { name: who.name, role: who.role }}>
          <Nav login={auth().origin} home={`http://${sent.get("host")}`} />
          {children}
        </WhoProvider>
      </body>
    </html>
  );
}
