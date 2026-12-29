import { type NextRequest, NextResponse } from "next/server";
import { config as hub } from "@/lib/config";

const LOCAL = /^(127\.0\.0\.1|localhost)(:\d{1,5})?$/;

/** The app has no login, because it runs only on its owner's computer. Other hosts and websites are turned away here. */
export function allowed(headers: Headers): boolean {
  const host = headers.get("host") ?? "";
  if (!LOCAL.test(host)) return false;
  const origin = headers.get("origin");
  if (origin && origin !== `http://${host}`) return false;
  const site = headers.get("sec-fetch-site");
  const navigation = headers.get("sec-fetch-mode") === "navigate";
  return !site || site === "same-origin" || site === "none" || navigation;
}

export function proxy(request: NextRequest) {
  if (!allowed(request.headers)) return new NextResponse("Hub działa tylko lokalnie.", { status: 403 });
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
