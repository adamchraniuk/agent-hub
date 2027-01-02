import { type Auth, createAuth, fromThisApp, gatePage } from "auth-client";
import { languageOf, sayIn } from "language";
import { type NextRequest, NextResponse } from "next/server";
import { apiUrl, authUrl, hubOrigin } from "@/settings";

let opened: Auth | undefined;
const auth = () => (opened ??= createAuth({ url: authUrl() }));

/** Here and not in next.config, whose headers and rewrites are fixed when the app is built. */
export async function proxy(request: NextRequest) {
  const response = await answer(request);
  response.headers.set("Content-Security-Policy", `frame-ancestors ${hubOrigin()}`);
  return response;
}

async function answer(request: NextRequest): Promise<Response> {
  const { pathname, search, searchParams } = request.nextUrl;
  if (!fromThisApp(request.headers)) return new NextResponse(sayIn(languageOf(request.headers))("Ta aplikacja działa tylko lokalnie.", "This app works only on this computer."), { status: 403 });
  if (pathname.startsWith("/api/")) return NextResponse.rewrite(new URL(pathname + search, apiUrl()));
  if (pathname.startsWith("/_next/")) return NextResponse.next();
  // Guests have the screen only in the hub's frame, as a part of its chat. An older browser does not say what it opens, and then the address decides.
  const framed = ["1", "app"].includes(searchParams.get("embed") ?? "") && request.headers.get("sec-fetch-dest") !== "document";
  const elsewhere = await gatePage(auth(), request, framed ? "guest" : "user");
  // The headers of a redirect made by the platform cannot be changed.
  return elsewhere ? new NextResponse(elsewhere.body, elsewhere) : NextResponse.next();
}

export const config = { matcher: "/((?!_next/static).*)" };
