import { type CallHandler, type ExecutionContext, Injectable, type NestInterceptor } from "@nestjs/common";
import type { Identity } from "auth-client";
import type { Request } from "express";
import { OfficeService } from "./office.service.ts";

/** Before any other work, so that the first request after signing in, whichever it is, finds the Office of the guest. */
@Injectable()
export class AdoptGuestOffice implements NestInterceptor {
  constructor(private readonly offices: OfficeService) {}

  async intercept(context: ExecutionContext, next: CallHandler) {
    const { identity } = context.switchToHttp().getRequest<Request & { identity?: Identity }>();
    if (identity?.guests.length) await this.offices.adopt(identity.id, identity.guests);
    return next.handle();
  }
}
