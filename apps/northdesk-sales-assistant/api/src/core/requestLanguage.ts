import type { NextFunction, Request, Response } from "express";
import { type Language, languageOf } from "language";
import { inLanguage } from "language/server";

export const requestLanguage = (request: Request): Language => languageOf({ get: (name: string) => request.get(name) ?? null });

export const inRequestLanguage = (request: Request, _response: Response, next: NextFunction): void => inLanguage(requestLanguage(request), next);
