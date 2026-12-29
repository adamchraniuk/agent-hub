import { languageOf, sayIn } from "language";
import { AccessRefused, type Auth, type Needed } from "./auth";

/** For a page of an app: where to send the visitor instead, or null to show the page. The data behind it is guarded by the API. */
export async function gatePage(auth: Auth, { nextUrl, headers }: { nextUrl: URL; headers: Headers }, needed: Needed): Promise<Response | null> {
  const here = `http://${headers.get("host")}${nextUrl.pathname}${nextUrl.search}`;
  const right = auth.canonical(here);
  if (right) return Response.redirect(right, 307);
  try {
    await auth.require(headers, needed);
    return null;
  } catch (error) {
    if (!(error instanceof AccessRefused)) throw error;
    if (error.status !== 503) return Response.redirect(auth.loginUrl(here), 307);
    return new Response(sayIn(languageOf(headers))("Logowanie teraz nie działa. Uruchamia je „bun run start” w głównym folderze.", "Signing in does not work now. “bun run start” in the main folder starts it."), { status: 503, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  }
}
