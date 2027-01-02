import type { AuditLog } from "audit-log";
import { APIError, createAuthMiddleware, getSessionFromCtx } from "better-auth/api";
import { noteSignOut } from "./signEvents.ts";

const ACCESS = ["role", "banned", "isAnonymous"];

/**
 * Nobody changes their own role or access, so the system always keeps an admin.
 * Better Auth refuses only an own ban, and in `update-user` only one written as `true`.
 */
export const keepOwnAccess = (log: AuditLog) => createAuthMiddleware(async (ctx) => {
  await noteSignOut(log, ctx);
  const changesAccess = ctx.path === "/admin/set-role" || (ctx.path === "/admin/update-user" && ACCESS.some((name) => Object.hasOwn(Object(ctx.body?.data), name)));
  if (!changesAccess) return;
  const session = await getSessionFromCtx<{ role?: string | null }>(ctx);
  // Better Auth refuses everybody else by itself, with 403.
  if (!session?.user.role?.split(",").includes("admin")) return;
  // The body is not checked yet, and Better Auth itself turns the id into text.
  if (String(ctx.body?.userId) === session.user.id) throw new APIError("BAD_REQUEST", { code: "YOU_CANNOT_CHANGE_YOUR_OWN_ACCESS", message: "You cannot change your own role and access." });
});
