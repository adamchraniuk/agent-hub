import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { AppModule } from "./app.module.ts";
import { configureApp } from "./core/configureApp.ts";

const PORT = Number(process.env.PORT ?? 3006);

const app = await NestFactory.create<NestExpressApplication>(AppModule, { logger: ["warn", "error"] });
configureApp(app);
await app.listen(PORT);
console.log(`API: http://localhost:${PORT}`);
