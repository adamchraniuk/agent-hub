import { languageOf, sayIn } from "language";
import { type NextRequest, NextResponse } from "next/server";
import { allows, AuthUnavailable, fromThisApp, moveTo, type Role } from "auth-client";
import { auth } from "@/lib/access";
import { config as hub } from "@/lib/config";

export { fromThisApp as allowed };

const PAGES: [string, Role][] = [["/skills", "user"], ["/runs", "admin"], ["/monitoring", "admin"], ["/log", "admin"], ["/evals", "admin"], ["/graphs", "admin"], ["/agents", "admin"]];

/** Leads a visitor to a session, or away from a page that is not for them. The data behind the pages is guarded by each route of the API. */
async function gate({ nextUrl, headers }: NextRequest): Promise<Response | null> {
  if (/^\/(api|_next)\//.test(nextUrl.pathname)) return null;
  const here = `http://${headers.get("host")}${nextUrl.pathname}${nextUrl.search}`;
  const right = auth().canonical(here);
  if (right) return moveTo(right);
  const needed = PAGES.find(([path]) => nextUrl.pathname === path || nextUrl.pathname.startsWith(`${path}/`))?.[1] ?? "guest";
  try {
    const who = await auth().identify(headers);
    if (who && allows(who, needed)) return null;
    if (!who && needed === "guest") return NextResponse.redirect(auth().guestUrl(here));
    if (!who || who.role === "guest") return NextResponse.redirect(auth().loginUrl(here));
    return NextResponse.redirect(new URL("/", here));
  } catch (error) {
    if (!(error instanceof AuthUnavailable)) throw error;
    return new NextResponse(sayIn(languageOf(headers))("Logowanie teraz nie działa. Hub uruchamia je poleceniem „bun run start”.", "Signing in does not work now. The hub starts it with “bun run start”."), { status: 503, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  }
}

export async function proxy(request: NextRequest) {
  if (!fromThisApp(request.headers)) return new NextResponse(sayIn(languageOf(request.headers))("Hub działa tylko lokalnie.", "The hub works only on this computer."), { status: 403, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  const elsewhere = await gate(request);
  if (elsewhere) return elsewhere;
  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  const dev = process.env.NODE_ENV === "development";
  const policy = [
    "default-src 'self'", `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ""}`,
    `style-src 'self' ${dev ? "'unsafe-inline'" : `'nonce-${nonce}'`}`, "img-src 'self' data:", "font-src 'self'", "connect-src 'self'", `frame-src ${[hub.parcel(), hub.invoices()].map((url) => new URL(url).origin).join(" ")}`,
    "object-src 'none'", "base-uri 'none'", "form-action 'self'", "frame-ancestors 'none'",
  ].join("; ");
  const headers = new Headers(request.headers);
  headers.set("x-nonce", nonce);
  headers.set("Content-Security-Policy", policy);
  const response = NextResponse.next({ request: { headers } });
  response.headers.set("Content-Security-Policy", policy);
  response.headers.set("X-Content-Type-Options", "nosniff");
  response.headers.set("Referrer-Policy", "no-referrer");
  response.headers.set("Cross-Origin-Resource-Policy", "same-origin");
  response.headers.set("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  return response;
}

// The body of a file must not wait in memory here, where nobody has checked the session yet. The route makes the checks of this file itself.
export const config = { matcher: "/((?!_next/static|api/files$).*)" };
