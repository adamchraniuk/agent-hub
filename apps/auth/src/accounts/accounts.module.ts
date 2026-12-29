import { Inject, Module, type OnApplicationShutdown } from "@nestjs/common";
import { type Settings, SETTINGS } from "../core/settings.ts";
import { type Accounts, ACCOUNTS, openAccounts } from "./accounts.ts";

@Module({
  providers: [{ provide: ACCOUNTS, useFactory: (settings: Settings) => openAccounts(settings), inject: [SETTINGS] }],
  exports: [ACCOUNTS],
})
export class AccountsModule implements OnApplicationShutdown {
  constructor(@Inject(ACCOUNTS) private readonly accounts: Accounts) {}

  onApplicationShutdown() {
    return this.accounts.close();
  }
}
