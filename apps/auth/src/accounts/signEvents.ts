import type { AuditLog, EventName, NewEvent } from "audit-log";
import { APIError, createAuthMiddleware, getSessionFromCtx } from "better-auth/api";

type User = { id: string; name: string; role?: string | null; isAnonymous?: boolean | null };

const BY_ADMIN: Record<string, EventName> = {
  "/admin/create-user": "account-made", "/admin/set-role": "role-set", "/admin/ban-user": "blocked", "/admin/unban-user": "unblocked", "/admin/set-user-password": "password-set",
};

export const actorOf = ({ id, name, role, isAnonymous }: User) => ({ id, name, role: isAnonymous ? "guest" : role === "admin" ? "admin" : "user" });

/** A log that cannot be written must not lock out the admin who would repair it. */
export const noted = (log: AuditLog, event: NewEvent) => log.write(event).catch((error: unknown) => console.error("Event not saved:", event.event, error));

type Ctx = Parameters<Parameters<typeof createAuthMiddleware>[0]>[0];
const personIn = async (ctx: Ctx) => (ctx.headers ? ((await getSessionFromCtx(ctx).catch(() => null))?.user as User | undefined) : undefined);

/** After it the session is gone, so this runs before. */
export async function noteSignOut(log: AuditLog, ctx: Ctx): Promise<void> {
  if (ctx.path !== "/sign-out") return;
  const user = await personIn(ctx);
  if (user) await noted(log, { event: "signed-out", who: actorOf(user) });
}

export const noteSigning = (log: AuditLog) => createAuthMiddleware(async (ctx) => {
  const { returned, newSession } = ctx.context;
  const failed = returned instanceof APIError;
  if (ctx.path === "/sign-in/email") {
    if (!failed && newSession) return void (await noted(log, { event: "signed-in", who: actorOf(newSession.user as User) }));
    // What was typed is not saved, because it may be a password in the wrong field.
    const email: unknown = ctx.body?.email;
    const known = typeof email === "string" ? await ctx.context.internalAdapter.findUserByEmail(email.toLowerCase()).catch(() => null) : null;
    return void (await noted(log, { event: "signed-in", who: null, things: known ? [known.user.id] : undefined, failed: true }));
  }
  const byPerson = ctx.path === "/change-password";
  const event = byPerson ? "password-set" : ctx.path === "/admin/update-user" && ctx.body?.data?.role ? "role-set" : BY_ADMIN[ctx.path];
  if (!event) return;
  const user = await personIn(ctx);
  // Without a session it is a stranger, who was refused, or the command of the owner of this computer.
  if (!user && failed) return;
  const made = (returned as { user?: { id?: string } } | undefined)?.user?.id;
  const thing = byPerson ? user?.id : event === "account-made" ? made : ctx.body?.userId;
  const role: unknown = ctx.body?.role ?? ctx.body?.data?.role;
  await noted(log, {
    event, who: user ? actorOf(user) : null, things: thing && !failed ? [String(thing)] : undefined, failed,
    detail: !user ? "command" : (event === "role-set" || event === "account-made") && (role === "admin" || role === "user") ? role : undefined,
  });
});
