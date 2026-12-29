import { Module } from "@nestjs/common";
import { AccountsModule } from "../accounts/accounts.module.ts";
import { IdentityModule } from "../identity/identity.module.ts";
import { PagesController } from "./pages.controller.ts";

@Module({ imports: [AccountsModule, IdentityModule], controllers: [PagesController] })
export class PagesModule {}
