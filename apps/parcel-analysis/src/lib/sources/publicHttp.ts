import { lookup as resolve } from "node:dns";
import { Agent, request } from "node:https";
import { BlockList, isIP } from "node:net";

/** Addresses from public registers are entered by hundreds of offices, so nothing in them is trusted: not the host, not where it redirects, not the size. */
const LOCAL = new BlockList();
for (const [net, bits] of [["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16], ["172.16.0.0", 12], ["192.0.0.0", 24], ["192.0.2.0", 24], ["192.88.99.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15], ["198.51.100.0", 24], ["203.0.113.0", 24], ["224.0.0.0", 3]] as const) LOCAL.addSubnet(net, bits, "ipv4");
const GLOBAL_V6 = new BlockList();
GLOBAL_V6.addSubnet("2000::", 3, "ipv6");
/** Ranges inside the global one that lead back to IPv4 or nowhere. */
const HIDDEN_V6 = new BlockList();
for (const [net, bits] of [["2001::", 23], ["2001:db8::", 32], ["2002::", 16]] as const) HIDDEN_V6.addSubnet(net, bits, "ipv6");

export const isPublicAddress = (address: string): boolean =>
  isIP(address) === 4 ? !LOCAL.check(address, "ipv4") : isIP(address) === 6 && GLOBAL_V6.check(address, "ipv6") && !HIDDEN_V6.check(address, "ipv6");

/** What can be said from the address alone. Where the name leads is checked when the connection is made. */
export const isPublic = ({ protocol, hostname, port, username, password }: URL) =>
  protocol === "https:" && !port && !username && !password && !isIP(hostname) && /^(?:[a-z\d-]+\.)+[a-z]{2,}$/i.test(hostname) && !/\.(?:local|localhost|internal|intranet|lan|home|corp|arpa|test|example|invalid|onion)$/i.test(hostname);

export class NotPublic extends Error {}

const PER_HOST = 2;
const waiting = new Map<string, { running: number; queue: (() => void)[] }>();
/** The servers of some cities block a client that asks for many things at once. */
async function inTurn<T>(host: string, work: () => Promise<T>): Promise<T> {
  const line = waiting.get(host) ?? { running: 0, queue: [] };
  waiting.set(host, line);
  if (line.running >= PER_HOST) await new Promise<void>((go) => line.queue.push(go));
  else line.running++;
  try {
    return await work();
  } finally {
    const next = line.queue.shift();
    if (next) next();
    else if (--line.running === 0) waiting.delete(host);
  }
}

export interface PublicAnswer {
  status: number;
  headers: Record<string, string | undefined>;
  body: Uint8Array;
}
interface Options {
  headers?: Record<string, string>;
  maxBytes: number;
  signal: AbortSignal;
  /** Told about each piece as it comes, also when the answer breaks off later. */
  onBytes?: (count: number) => void;
}

/** Kept connections were checked when they were made. */
const agent = new Agent({ keepAlive: true, maxSockets: PER_HOST, timeout: 15_000 });

function once(url: URL, { headers, maxBytes, signal, onBytes }: Options): Promise<PublicAnswer> {
  return new Promise((done, fail) => {
    const call = request(url, {
      headers: { "User-Agent": "Mozilla/5.0 (parcel demo)", ...headers }, signal, agent,
      // The checked address is the one that is used, so a name cannot change where it leads in between.
      lookup: (host, _options, reply) => resolve(host, { all: true }, (error, found) => {
        if (error) return reply(error, "", 4);
        const bad = !found.length || found.some((a) => !isPublicAddress(a.address));
        if (bad) return reply(new NotPublic(`${host} does not lead to a public address`), "", 4);
        const best = found.find((a) => a.family === 4) ?? found[0]!;
        if ((_options as { all?: boolean }).all) (reply as unknown as (e: null, a: { address: string; family: number }[]) => void)(null, [best]);
        else reply(null, best.address, best.family);
      }),
    }, (response) => {
      const head = Object.fromEntries(Object.entries(response.headers).map(([k, v]) => [k, Array.isArray(v) ? v[0] : v]));
      const status = response.statusCode ?? 0;
      if (status >= 300 && status < 400) {
        response.destroy();
        return done({ status, headers: head, body: new Uint8Array() });
      }
      const chunks: Buffer[] = [];
      let size = 0;
      response.on("data", (chunk: Buffer) => {
        size += chunk.length;
        onBytes?.(chunk.length);
        if (size > maxBytes) response.destroy(new Error(`larger than ${Math.round(maxBytes / 1_000_000)} MB`));
        else chunks.push(chunk);
      });
      response.on("end", () => done({ status, headers: head, body: new Uint8Array(Buffer.concat(chunks)) }));
      response.on("error", fail);
    });
    call.on("error", fail);
    call.end();
  });
}

const REDIRECTS = 5;

export async function getPublic(address: string, options: Options): Promise<PublicAnswer> {
  let url = new URL(address);
  for (let step = 0; step <= REDIRECTS; step++) {
    if (!isPublic(url)) throw new NotPublic(`${url.hostname} is not a public https page`);
    const here = url;
    const answer = await inTurn(here.hostname, () => once(here, options));
    const next = answer.headers.location;
    if (answer.status < 300 || answer.status >= 400 || !next) return answer;
    url = new URL(next, here);
  }
  throw new Error("too many redirects");
}
