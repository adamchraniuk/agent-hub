import { Module } from "@nestjs/common";
import { APP_GUARD } from "@nestjs/core";
import { AccessGuard } from "auth-client/nest";
import { AccountsModule } from "../accounts/accounts.module.ts";
import { IdentityController } from "./identity.controller.ts";
import { IdentityService } from "./identity.service.ts";

@Module({
  imports: [AccountsModule],
  controllers: [IdentityController],
  // The other apps give the guard a client of this service; here it asks the accounts directly.
  providers: [IdentityService, { provide: APP_GUARD, useFactory: (identities: IdentityService) => new AccessGuard(identities), inject: [IdentityService] }],
  exports: [IdentityService],
})
export class IdentityModule {}
