import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { AppModule } from "./app.module.ts";
import { APP_OPTIONS, configureApp, listen } from "./core/configureApp.ts";

const PORT = Number(process.env.PORT ?? 3006);

const app = await NestFactory.create<NestExpressApplication>(AppModule, { ...APP_OPTIONS, logger: ["warn", "error"] });
configureApp(app);
app.enableShutdownHooks();
await listen(app, PORT);
console.log(`API: ${await app.getUrl()}`);
