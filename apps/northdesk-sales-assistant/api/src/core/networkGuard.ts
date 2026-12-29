import { ForbiddenException, UnsupportedMediaTypeException } from "@nestjs/common";
import type { NextFunction, Request, Response } from "express";
import type { Env } from "./tokens.ts";

const LOCAL_HOSTS = "127.0.0.1,localhost";
const PANEL = "http://localhost:5176,http://127.0.0.1:5176";

const list = (value: string) => value.split(",").map((item) => item.trim()).filter(Boolean);

export const listenAddress = (env: Env): string => env.API_HOST || "127.0.0.1";

/** Turns away other hosts and other websites. The page's origin differs from the API's, because the panel's own server forwards its requests. */
export function networkGuard(env: Env) {
  const hosts = new Set(list(env.ALLOWED_HOSTS || LOCAL_HOSTS));
  const origins = new Set(list(env.ALLOWED_ORIGINS || PANEL));

  return (request: Request, _response: Response, next: NextFunction): void => {
    const { origin, "sec-fetch-site": site } = request.headers;
    const allowed =
      hosts.has(request.hostname) && (!origin || origins.has(origin)) && (!site || site === "same-origin" || site === "none");
    if (!allowed) throw new ForbiddenException("Forbidden: this host or website may not use the API");

    const hasBody = Number(request.headers["content-length"] ?? 0) > 0 || request.headers["transfer-encoding"] !== undefined;
    if (hasBody && !request.is("application/json")) {
      throw new UnsupportedMediaTypeException("Invalid request: the body must be application/json");
    }
    next();
  };
}
