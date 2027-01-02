import { allows, fromThisApp, gatePage } from "auth-client";
import { languageOf, sayIn } from "language";
import { type NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/server/access";
import { hubOrigin } from "@/lib/server/hub";

const forAdmins = (request: NextRequest) => /^\/species(?:\/|$)/.test(request.nextUrl.pathname);

/** Here and not in next.config, whose headers are fixed when the app is built. */
export async function proxy(request: NextRequest) {
  const response = await answer(request);
  response.headers.set("Content-Security-Policy", `frame-ancestors ${forAdmins(request) ? "'none'" : hubOrigin()}`);
  return response;
}

async function answer(request: NextRequest): Promise<Response> {
  if (!fromThisApp(request.headers)) return new NextResponse(sayIn(languageOf(request.headers))("Ta aplikacja działa tylko lokalnie.", "This app works only on this computer."), { status: 403 });
  if (/^\/(api|_next)\//.test(request.nextUrl.pathname)) return NextResponse.next();
  // Guests have the editor only in the hub's frame, as a part of its chat. An older browser does not say what it opens, and then the address decides.
  const framed = !forAdmins(request) && ["1", "app"].includes(request.nextUrl.searchParams.get("embed") ?? "") && request.headers.get("sec-fetch-dest") !== "document";
  const elsewhere = await gatePage(auth(), request, framed ? "guest" : "user");
  if (!elsewhere && forAdmins(request)) {
    const who = await auth().identify(request.headers);
    if (!who || !allows(who, "admin")) return NextResponse.redirect(new URL("/", `http://${request.headers.get("host")}`));
  }
  // The headers of a redirect made by the platform cannot be changed.
  return elsewhere ? new NextResponse(elsewhere.body, elsewhere) : NextResponse.next();
}

export const config = { matcher: "/((?!_next/static).*)" };
