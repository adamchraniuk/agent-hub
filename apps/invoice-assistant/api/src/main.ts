import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { AppModule } from "./app.module.ts";
import { configureApp } from "./core/configureApp.ts";
import type { Settings } from "./core/settings.ts";
import { SETTINGS } from "./core/tokens.ts";

const app = await NestFactory.create<NestExpressApplication>(AppModule, { logger: ["warn", "error"] });
configureApp(app);
app.enableShutdownHooks();
await app.listen(Number(app.get<Settings>(SETTINGS).api.port || 80), "127.0.0.1");
console.log(`API: ${await app.getUrl()}`);
