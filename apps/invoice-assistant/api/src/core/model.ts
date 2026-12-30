import { type ModelCall, ModelUnavailable } from "agent-models";
import { trackedCall } from "model-usage";
import { places } from "./places.ts";

export function openModel(spec: string | undefined): ModelCall | null {
  if (!spec) return null;
  try {
    const call = trackedCall(spec, { app: "invoices", env: process.env });
    return (request) => places.run(() => call(request), { signal: request.signal });
  } catch (error) {
    if (!(error instanceof ModelUnavailable)) throw error;
    console.warn(`Model: ${error.message}`);
    return null;
  }
}
