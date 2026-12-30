import { type CallHandler, type ExecutionContext, Injectable, type NestInterceptor } from "@nestjs/common";
import type { Identity } from "auth-client";
import type { Request } from "express";
import { asUsage, fromRequest } from "model-usage";

/** The model calls of every route belong to the person who asked. */
@Injectable()
export class UsageInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler) {
    const request = context.switchToHttp().getRequest<Request & { identity?: Identity }>();
    if (!request.identity) return next.handle();
    return asUsage(fromRequest(request.identity, { get: (name) => request.header(name) ?? null }), () => next.handle());
  }
}
