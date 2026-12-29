import { ForbiddenException, UnsupportedMediaTypeException } from "@nestjs/common";
import type { NextFunction, Request, Response } from "express";
import { say } from "language";
import type { Env } from "./tokens.ts";

const LOCAL_HOSTS = "127.0.0.1,localhost";
const PANEL = "http://localhost:5176,http://127.0.0.1:5176";

const list = (value: string) => value.split(",").map((item) => item.trim()).filter(Boolean);

function originOf(value: string): string {
  const url = URL.parse(value);
  if (!url || !["http:", "https:"].includes(url.protocol)) throw new Error(`ALLOWED_ORIGINS: "${value}" is not an address like https://panel.example.com`);
  return url.origin;
}

function hostOf(value: string): string {
  const url = value.includes("/") ? null : URL.parse(`http://${value}`);
  if (!url) throw new Error(`ALLOWED_HOSTS: "${value}" is not a host name like api.example.com`);
  return url.hostname;
}

export const listenAddress = (env: Env): string => env.API_HOST || "127.0.0.1";

export const panelOrigins = (env: Env): string[] => list(env.ALLOWED_ORIGINS || PANEL).map(originOf);

/** Turns away other hosts and other websites. The page's origin differs from the API's, because the panel's own server forwards its requests. */
export function networkGuard(env: Env) {
  const hosts = new Set(list(env.ALLOWED_HOSTS || LOCAL_HOSTS).map(hostOf));
  const origins = new Set(panelOrigins(env));

  return (request: Request, _response: Response, next: NextFunction): void => {
    const { origin, "sec-fetch-site": site } = request.headers;
    const allowed =
      hosts.has(request.hostname?.toLowerCase()) && (!origin || origins.has(origin)) && (!site || site === "same-origin" || site === "none");
    if (!allowed) throw new ForbiddenException(say("Brak dostępu: ten adres lub ta strona nie może korzystać z API", "Forbidden: this host or website may not use the API"));

    const hasBody = Number(request.headers["content-length"] ?? 0) > 0 || request.headers["transfer-encoding"] !== undefined;
    if (hasBody && !request.is("application/json")) {
      throw new UnsupportedMediaTypeException(say("Błędne żądanie: treść musi mieć typ application/json", "Invalid request: the body must be application/json"));
    }
    next();
  };
}
