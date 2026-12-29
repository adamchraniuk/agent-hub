import { Module } from "@nestjs/common";
import { CoreModule } from "./core/core.module.ts";
import { IdentityModule } from "./identity/identity.module.ts";
import { PagesModule } from "./pages/pages.module.ts";

@Module({ imports: [CoreModule, IdentityModule, PagesModule] })
export class AppModule {}
