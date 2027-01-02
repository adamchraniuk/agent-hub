import { languageOf, sayIn } from "language";
import { AccessRefused, type Auth, type Needed } from "./auth";

/** Next.js takes localhost and 127.0.0.1 for one host and cuts it out of "Location", so a redirect between them comes back to the same page. */
export const moveTo = (address: string) => new Response(null, { headers: { Refresh: `0; url=${address}`, "Cache-Control": "no-store" } });

/** For a page of an app: where to send the visitor instead, or null to show the page. The data behind it is guarded by the API. */
export async function gatePage(auth: Auth, { nextUrl, headers }: { nextUrl: URL; headers: Headers }, needed: Needed): Promise<Response | null> {
  const here = `http://${headers.get("host")}${nextUrl.pathname}${nextUrl.search}`;
  const right = auth.canonical(here);
  if (right) return moveTo(right);
  try {
    await auth.require(headers, needed);
    return null;
  } catch (error) {
    if (!(error instanceof AccessRefused)) throw error;
    if (error.status !== 503) return Response.redirect(auth.loginUrl(here), 307);
    return new Response(sayIn(languageOf(headers))("Logowanie teraz nie działa. Uruchamia je „bun run start” w głównym folderze.", "Signing in does not work now. “bun run start” in the main folder starts it."), { status: 503, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  }
}
