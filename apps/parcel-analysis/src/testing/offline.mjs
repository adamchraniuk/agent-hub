import { appendFileSync, mkdirSync } from "node:fs";
import net from "node:net";

/** Loaded before the server of the browser tests. An address outside this computer gets an error at once, and its name fails the whole run in `e2e/outside.ts`, because the app itself goes on without a service that does not answer. */
const LOCAL = /^(localhost|127\.\d+\.\d+\.\d+|::1|\[::1\])$/;
const connect = net.Socket.prototype.connect;
net.Socket.prototype.connect = function (...args) {
  const [first, second] = Array.isArray(args[0]) ? args[0] : args;
  const host = first && typeof first === "object" ? (first.path ? "localhost" : (first.host ?? "localhost")) : typeof second === "string" ? second : "localhost";
  if (LOCAL.test(host)) return connect.apply(this, args);
  mkdirSync("test-results", { recursive: true });
  appendFileSync("test-results/outside.txt", `${host}\n`);
  return this.destroy(new Error(`The tests ask no public service: ${host}`));
};
