import type { Metadata } from "next";
import { connection } from "next/server";
import type { ReactNode } from "react";
import "agent-graph/style.css";
import "./globals.css";

export const metadata: Metadata = { title: "Złóż komputer", description: "Dobór części do komputera pod potrzeby i budżet" };

export default async function RootLayout({ children }: { children: ReactNode }) {
  await connection();
  return (
    <html lang="pl">
      <body>{children}</body>
    </html>
  );
}
