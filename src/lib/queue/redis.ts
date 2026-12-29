import { Redis } from "ioredis";
import { config } from "../config";

export const QUEUE = "hub-tasks";
/** Choosing an agent and the hub's own answers. Apart from the agents' work, so that the hub can answer and stop work while all agents are busy. */
export const DESK = "hub-desk";
export const ALIVE = "hub:worker";
export const CANCEL = "hub:cancel";
export const DAY = 24 * 60 * 60;

/** Fails at once when Redis is down, so the page can say so instead of waiting. */
export function connect(options: { patient?: boolean; listens?: boolean } = {}): Redis {
  const redis = new Redis(config.redis(), { maxRetriesPerRequest: null, enableOfflineQueue: !!options.patient, enableReadyCheck: !options.listens, retryStrategy: () => 500 });
  let told = false;
  redis.on("error", (error: Error) => {
    if (!told) console.error("Redis:", error.message);
    told = true;
  });
  redis.on("ready", () => { told = false; });
  return redis;
}
