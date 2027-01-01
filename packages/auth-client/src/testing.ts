import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { exportJWK, generateKeyPair, SignJWT } from "jose";
import { AUDIENCE, SESSION_COOKIE, TOKEN_KIND } from "./auth";
import type { Identity, Role } from "./identity";

export type TestPerson = Partial<Identity> & { role: Role };

/** A login service for tests: it signs real tokens for people that the test makes up. Runs under Bun and Node. */
export async function startTestAuth(options: { port?: number; serviceKey?: string } = {}) {
  const { publicKey, privateKey } = await generateKeyPair("EdDSA", { extractable: true });
  const jwk = { ...(await exportJWK(publicKey)), kid: "test", alg: "EdDSA" };
  const sessions = new Map<string, Identity>();
  const asked: string[] = [];
  let origin = "";
  let keysAnswer: { status: number; body: string } | undefined;

  const sign = ({ id, role, name, guests, viaHub }: Identity, expires = "5m") =>
    new SignJWT({ kind: TOKEN_KIND, role, name, guests, ...(viaHub && { via: "hub" }) }).setProtectedHeader({ alg: "EdDSA", kid: "test" }).setSubject(id).setIssuer(origin).setAudience(AUDIENCE).setIssuedAt().setExpirationTime(expires).sign(privateKey);

  const server = createServer((request, response) => {
    void (async () => {
      const send = (status: number, body: unknown) => response.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(body));
      const path = new URL(request.url ?? "/", "http://test").pathname;
      asked.push(path);
      if (path === "/api/auth/jwks" && keysAnswer) return response.writeHead(keysAnswer.status, { "content-type": "application/json" }).end(keysAnswer.body);
      if (path === "/api/auth/jwks") return send(200, { keys: [jwk] });
      if (path === "/api/identity/token") {
        const found = sessions.get((request.headers.cookie ?? "").split(`${SESSION_COOKIE}=`)[1] ?? "");
        return found ? send(200, { token: await sign(found) }) : send(401, {});
      }
      if (path === "/api/identity/act-for") {
        if (request.headers["x-service-key"] !== options.serviceKey) return send(403, {});
        let text = "";
        for await (const chunk of request) text += chunk;
        const { id } = JSON.parse(text) as { id: string };
        const found = [...sessions.values()].find((person) => person.id === id);
        return found ? send(200, { token: await sign({ ...found, viaHub: true }) }) : send(404, {});
      }
      return send(404, {});
    })();
  });
  await new Promise<void>((done) => server.listen(options.port ?? 0, "127.0.0.1", done));
  origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

  /** Starts a session and gives the header that a browser would send. */
  function signIn(person: TestPerson): { cookie: string } {
    const identity: Identity = { id: person.role, name: person.role, guests: [], viaHub: false, ...person };
    const session = crypto.randomUUID();
    sessions.set(session, identity);
    return { cookie: `${SESSION_COOKIE}=${session}` };
  }

  return {
    url: origin,
    signIn,
    /** Ends all sessions of a person, as blocking the account does. */
    block(id: string) { for (const [session, person] of sessions) if (person.id === id) sessions.delete(session); },
    sign,
    /** What the service says instead of its public keys; without it the keys again. */
    breakKeys(answer?: { status: number; body: string }) { keysAnswer = answer; },
    /** The paths that the apps have asked for. */
    asked,
    stop: () => new Promise<void>((done) => { server.closeAllConnections(); server.close(() => done()); }),
  };
}
export type TestAuth = Awaited<ReturnType<typeof startTestAuth>>;
