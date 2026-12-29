import type { Metadata } from "next";
import { connection } from "next/server";
import type { ReactNode } from "react";
import { Nav } from "@/components/Nav";
import "./globals.css";

export const metadata: Metadata = { title: "Agent Hub", description: "Jeden czat i jeden panel dla wszystkich agentów" };

export default async function RootLayout({ children }: { children: ReactNode }) {
  await connection();
  return (
    <html lang="pl">
      <body>
        <Nav />
        {children}
      </body>
    </html>
  );
}
