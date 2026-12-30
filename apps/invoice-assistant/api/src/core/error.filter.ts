import { type ArgumentsHost, Catch, type ExceptionFilter, HttpException } from "@nestjs/common";
import { say } from "language";
import type { Response } from "express";

/** Every failed request answers `{ error }`, as in the other apps. */
@Catch()
export class ErrorFilter implements ExceptionFilter {
  catch(error: unknown, host: ArgumentsHost): void {
    const { status, message } = describe(error);
    if (status === 500) console.error(error);
    host.switchToHttp().getResponse<Response>().status(status).json({ error: message });
  }
}

function describe(error: unknown): { status: number; message: string } {
  if (error instanceof HttpException) return { status: error.getStatus(), message: error.message };
  // Express reports a malformed address as a plain error with a status.
  if (error instanceof Error && "status" in error && typeof error.status === "number" && error.status < 500) return { status: error.status, message: error.message };
  return { status: 500, message: say("Błąd serwera.", "Server error.") };
}
