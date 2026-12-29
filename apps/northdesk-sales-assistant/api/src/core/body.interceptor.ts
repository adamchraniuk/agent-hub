import { BadRequestException, type CallHandler, type ExecutionContext, Injectable, type NestInterceptor, PayloadTooLargeException } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import type { Request } from "express";
import { say } from "language";

const MB = 1_000_000;
const DEFAULT_LIMIT_MB = 2;

/** For a route whose body may be larger than usual. */
export const BodyLimitMb = Reflector.createDecorator<number>();

/** Reads the body itself, because Express would read it before the guard has checked the login. */
@Injectable()
export class BodyInterceptor implements NestInterceptor {
  private readonly reflector = new Reflector();

  async intercept(context: ExecutionContext, next: CallHandler) {
    const request = context.switchToHttp().getRequest<Request>();
    const text = await read(request, this.reflector.get(BodyLimitMb, context.getHandler()) ?? DEFAULT_LIMIT_MB);
    if (text) request.body = parse(text);
    return next.handle();
  }
}

async function read(request: Request, limitMb: number): Promise<string> {
  const tooLarge = () => new PayloadTooLargeException(say(`Żądanie jest za duże: najwyżej ${limitMb} MB`, `The request is too large: ${limitMb} MB at most`));
  if (Number(request.headers["content-length"] ?? 0) > limitMb * MB) throw tooLarge();
  const parts: Buffer[] = [];
  let size = 0;
  // Leaving the loop must not close the connection, or the client would never get the answer.
  try {
    for await (const part of request.iterator({ destroyOnReturn: false })) {
      size += part.length;
      if (size > limitMb * MB) break;
      parts.push(part);
    }
  } catch {
    throw new BadRequestException(say("Żądanie nie dotarło w całości", "The request did not arrive whole"));
  }
  if (size > limitMb * MB) throw tooLarge();
  return Buffer.concat(parts).toString("utf8");
}

function parse(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    throw new BadRequestException(say("Błędne żądanie: treść musi być w formacie JSON", "Invalid request: the body must be JSON"));
  }
}
