import { z } from "zod";
import { DEFAULT_MODEL, resolveCall } from "../src/index";

const spec = process.argv[2] ?? DEFAULT_MODEL;
const call = resolveCall(spec, { env: process.env });
const { value, usage } = await call({ system: "Answer in one word.", prompt: "What is the capital of Poland?", schema: z.object({ city: z.string() }) });
console.log(spec, value, usage);
