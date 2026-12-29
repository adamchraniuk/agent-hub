import { type NextRequest, NextResponse } from "next/server";
import { allows, AuthUnavailable, type Role } from "auth-client";
import { auth } from "@/lib/access";
import { config as hub } from "@/lib/config";

const LOCAL = /^(127\.0\.0\.1|localhost)(:\d{1,5})?$/;

/** The hub runs only on its owner's computer. Other hosts and websites are turned away here, before anyone is asked who they are. */
export function allowed(headers: Headers): boolean {
  const host = headers.get("host") ?? "";
  if (!LOCAL.test(host)) return false;
  const origin = headers.get("origin");
  if (origin && origin !== `http://${host}`) return false;
  const site = headers.get("sec-fetch-site");
  const navigation = headers.get("sec-fetch-mode") === "navigate";
  return !site || site === "same-origin" || site === "none" || navigation;
}

const PAGES: [string, Role][] = [["/skills", "user"], ["/runs", "admin"], ["/evals", "admin"], ["/graphs", "admin"], ["/agents", "admin"]];

/** Leads a visitor to a session, or away from a page that is not for them. The data behind the pages is guarded by each route of the API. */
async function gate({ nextUrl, headers }: NextRequest): Promise<NextResponse | null> {
  if (/^\/(api|_next)\//.test(nextUrl.pathname)) return null;
  const here = `http://${headers.get("host")}${nextUrl.pathname}${nextUrl.search}`;
  const right = auth().canonical(here);
  if (right) return NextResponse.redirect(right);
  const needed = PAGES.find(([path]) => nextUrl.pathname === path || nextUrl.pathname.startsWith(`${path}/`))?.[1] ?? "guest";
  try {
    const who = await auth().identify(headers);
    if (who && allows(who, needed)) return null;
    if (!who && needed === "guest") return NextResponse.redirect(auth().guestUrl(here));
    if (!who || who.role === "guest") return NextResponse.redirect(auth().loginUrl(here));
    return NextResponse.redirect(new URL("/", here));
  } catch (error) {
    if (!(error instanceof AuthUnavailable)) throw error;
    return new NextResponse(`${error.message} Hub uruchamia logowanie poleceniem „bun run start”.`, { status: 503, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  }
}

export async function proxy(request: NextRequest) {
  if (!allowed(request.headers)) return new NextResponse("Hub działa tylko lokalnie.", { status: 403 });
  const elsewhere = await gate(request);
  if (elsewhere) return elsewhere;
  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  const dev = process.env.NODE_ENV === "development";
  const policy = [
    "default-src 'self'", `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ""}`,
    `style-src 'self' ${dev ? "'unsafe-inline'" : `'nonce-${nonce}'`}`, "img-src 'self' data:", "font-src 'self'", "connect-src 'self'", `frame-src ${new URL(hub.parcel()).origin}`,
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

export const config = { matcher: "/((?!_next/static).*)" };
