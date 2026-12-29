import { Module } from "@nestjs/common";
import { type Settings, SETTINGS } from "../core/settings.ts";
import { ACCOUNTS, openAccounts } from "./accounts.ts";

@Module({
  providers: [{ provide: ACCOUNTS, useFactory: (settings: Settings) => openAccounts(settings), inject: [SETTINGS] }],
  exports: [ACCOUNTS],
})
export class AccountsModule {}
