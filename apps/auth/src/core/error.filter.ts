import { type ArgumentsHost, Catch, type ExceptionFilter, HttpException } from "@nestjs/common";
import { say } from "language";
import type { Response } from "express";

/** Every failed request answers `{ error }`, as in the other apps. */
@Catch()
export class ErrorFilter implements ExceptionFilter {
  catch(error: unknown, host: ArgumentsHost): void {
    const response = host.switchToHttp().getResponse<Response>();
    const known = error instanceof HttpException;
    if (!known) console.error(error);
    response.status(known ? error.getStatus() : 500).json({ error: known ? error.message : say("Błąd serwera.", "Server error.") });
  }
}
