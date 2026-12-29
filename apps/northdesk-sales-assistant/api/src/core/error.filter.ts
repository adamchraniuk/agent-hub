import { type ArgumentsHost, Catch, type ExceptionFilter, HttpException } from "@nestjs/common";
import type { Request, Response } from "express";
import { say } from "language";
import { inLanguage } from "language/server";
import { requestLanguage } from "./requestLanguage.ts";

/** The panel reads `{ error }` from every failed request. */
@Catch()
export class ErrorFilter implements ExceptionFilter {
  catch(error: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const response = http.getResponse<Response>();
    const { status, message } = inLanguage(requestLanguage(http.getRequest<Request>()), () => describe(error));
    if (status === 500) console.error(error);
    if (response.headersSent) response.end();
    else response.status(status).json({ error: message });
  }
}

function describe(error: unknown): { status: number; message: string } {
  // The body parser fails with the runtime's own words for a body that is not JSON.
  if (error instanceof HttpException && error.message.startsWith("JSON Parse error")) {
    return { status: 400, message: say("Błędne żądanie: treść musi być w formacie JSON", "Invalid request: the body must be JSON") };
  }
  if (error instanceof HttpException) return { status: error.getStatus(), message: error.message };
  // Express reports a body that is too large as a plain error with a status.
  if (error instanceof Error && "status" in error && typeof error.status === "number" && error.status < 500) {
    return { status: error.status, message: error.message };
  }
  return { status: 500, message: say("Błąd serwera", "Server error") };
}
