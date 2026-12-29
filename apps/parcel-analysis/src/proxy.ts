import { fromThisApp, gatePage } from "auth-client";
import { type NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/server/access";

export async function proxy(request: NextRequest) {
  if (!fromThisApp(request.headers)) return new NextResponse("Ta aplikacja działa tylko lokalnie.", { status: 403 });
  if (/^\/(api|_next)\//.test(request.nextUrl.pathname)) return NextResponse.next();
  // Guests have the editor only in the hub's frame, as a part of its chat.
  const framed = request.nextUrl.searchParams.get("embed") === "1";
  return (await gatePage(auth(), request, framed ? "guest" : "user")) ?? NextResponse.next();
}

export const config = { matcher: "/((?!_next/static).*)" };
