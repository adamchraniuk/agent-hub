import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { AppModule } from "./app.module.ts";
import { configureApp } from "./core/configureApp.ts";
import { type Settings, SETTINGS } from "./core/settings.ts";

const app = await NestFactory.create<NestExpressApplication>(AppModule, { logger: ["warn", "error"] });
configureApp(app);
app.enableShutdownHooks();
const { url } = app.get<Settings>(SETTINGS);
await app.listen(Number(url.port || 80), url.hostname);
console.log(`Login: ${url.origin}`);
