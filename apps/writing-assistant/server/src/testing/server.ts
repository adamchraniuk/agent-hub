import { createAuth } from "auth-client";
import { createApp } from "../app.ts";
import { loadRules } from "../harness/prompt.ts";

/** The real agent without any model, for the browser tests of the hub: what it answers comes from its code alone. */
const reason = { pl: "W testach nie ma modelu.", en: "The tests have no model." };
Bun.serve({ hostname: "127.0.0.1", port: Number(process.env.PORT), fetch: createApp({ auth: createAuth({ url: process.env.AUTH_URL }), model: { ok: false, reason }, rules: loadRules() }) });
