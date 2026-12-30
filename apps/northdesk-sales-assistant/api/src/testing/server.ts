import "reflect-metadata";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { Test } from "@nestjs/testing";
import type { AgentTools, OrderRequest } from "../../../shared/types.ts";
import { type AgentDeps, createTools } from "../agent/tools.ts";
import { AppModule } from "../app.module.ts";
import { BACKOFFICE } from "../backoffice/tokens.ts";
import { APP_OPTIONS, configureApp, listen } from "../core/configureApp.ts";
import { CLOCK, ENV, type Env } from "../core/tokens.ts";

type Asked = AgentTools["requestOrder"]["input"];

/** Northdesk over HTTP with its own data, for the tests of an app that asks it. An order goes the way of the chat, but without a model. */
export async function startNorthdesk({ env, port = 0, now = () => new Date() }: { env: Env; port?: number; now?: () => Date }) {
  const testing = await Test.createTestingModule({ imports: [AppModule] }).overrideProvider(ENV).useValue(env).overrideProvider(CLOCK).useValue(now).compile();
  const app = testing.createNestApplication<NestExpressApplication>({ ...APP_OPTIONS, logger: false });
  configureApp(app);
  await listen(app, port);
  const deps = app.get<AgentDeps>(BACKOFFICE);
  return {
    url: await app.getUrl(),
    async order(input: Asked): Promise<Pick<OrderRequest, "id">> {
      const execute = createTools(deps, undefined, now()).requestOrder.execute as unknown as (input: Asked, options: object) => Promise<AgentTools["requestOrder"]["output"]>;
      return (await execute(input, { toolCallId: crypto.randomUUID(), messages: [], context: {} })).request;
    },
    stop: () => app.close(),
  };
}

if (import.meta.main) {
  const { order, stop } = await startNorthdesk({ env: process.env, port: Number(process.env.PORT) });
  await order({
    customerId: "CUS-0005",
    proof: "piotr.modrzew@amber-quay-logistics.example.com",
    delivery: { accountAddress: true },
    lines: [{ sku: "PAP-A4-080", quantity: 20 }, { sku: "WRI-PM-BLK", quantity: 3 }],
  });
  process.once("SIGTERM", () => void stop().then(() => process.exit(0)));
}
