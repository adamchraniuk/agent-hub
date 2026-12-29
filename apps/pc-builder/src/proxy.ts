import { fromThisApp, gatePage } from "auth-client";
import { languageOf, sayIn } from "language";
import { type NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/server/access";

export { fromThisApp as allowed };

export async function proxy(request: NextRequest) {
  if (!fromThisApp(request.headers)) return new NextResponse(sayIn(languageOf(request.headers))("Ta aplikacja działa tylko lokalnie.", "This app works only on this computer."), { status: 403 });
  const elsewhere = /^\/(api|_next)\//.test(request.nextUrl.pathname) ? null : await gatePage(auth(), request, "user");
  if (elsewhere) return elsewhere;
  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  const dev = process.env.NODE_ENV === "development";
  const policy = [
    "default-src 'self'", `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ""}`,
    `style-src 'self' ${dev ? "'unsafe-inline'" : `'nonce-${nonce}'`}`, "img-src 'self' data:", "font-src 'self'", "connect-src 'self'",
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
