import type { Metadata } from "next";
import { languageOf, sayIn } from "language";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { InvoicesApp } from "@/components/InvoicesApp";
import { auth } from "@/lib/access";
import { APPS, isApp, mayUseApp } from "@/lib/apps";
import { config } from "@/lib/config";
import "../../app.css";

type Params = Promise<{ app: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { app } = await params;
  const { name } = isApp(app) ? APPS[app] : notFound();
  return { title: `${sayIn(languageOf(await headers()))(name.pl, name.en)} · Agent Hub` };
}

/** The app stands here and not in its page, so that a move to another of its places never loads its screen again. */
export default async function Layout({ children, params }: { children: ReactNode; params: Params }) {
  const { app } = await params;
  if (!isApp(app)) notFound();
  const sent = await headers();
  const say = sayIn(languageOf(sent));
  const { name } = APPS[app];
  if (!mayUseApp(await auth().identify(sent).catch(() => null), APPS[app])) return <main className="stack"><h1>{say(name.pl, name.en)}</h1><p>{say("To konto nie ma dostępu do tej aplikacji.", "This account has no access to this app.")}</p></main>;
  return <>{children}<InvoicesApp parcelAgent={config.parcel()} invoicesAgent={config.invoices()} /></>;
}
