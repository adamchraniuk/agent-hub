# auth-client

Tells every app of the system who sends a request and what they may do. The accounts are in [apps/auth](../../apps/auth); this package only asks it and checks the answer.

```ts
import { allows, createAuth } from "auth-client";

const auth = createAuth({ url: process.env.AUTH_URL });
const who = await auth.identify(request.headers); // null: no session
if (!who || !allows(who, "user")) { /* 401 or 403 */ }
```

- `identify` reads the session cookie, or the `Bearer` token with which the hub acts for a person. A cookie from a page on another address is ignored, unless the address is in `origins`. It throws `AuthUnavailable` when the login service does not answer, so an app never takes that for a guest.
- `actFor(id)` gives the header with which the hub does a task for a person. It needs the service key.
- `loginUrl(back)`, `guestUrl(back)` and `canonical(address)` are the addresses for a page to redirect to. In Next.js, `moveTo(address)` leads to the canonical one, because Next.js shortens a redirect from localhost to 127.0.0.1 and it goes in circles.
- `who.guests` are the guests that this person was before signing in. An app that keeps data for people gives their data to `who.id`.

**NestJS:** `auth-client/nest` has `AccessGuard`, `@Access("guest" | "user" | "admin" | "agent" | "anyone")` and `@Who()`. A route without `@Access` is for admins only, so a forgotten decorator closes it.

"agent" (`mayUseAgent` outside NestJS) lets in an account, and a guest only when the hub works for them.

**In Next.js:** `gatePage(auth, request, needed)` in `proxy.ts` sends a visitor to the login, `auth.require(headers, needed)` guards a route of the API, and `fromThisApp(headers)` refuses other hosts and websites. An API behind a page with a server of its own names that page: `fromThisApp(headers, origins)`.

**Tests:** `startTestAuth()` from `auth-client/testing` is a login service that signs real tokens for made-up people.
