import type { Accounts } from "./accounts.ts";

/** Makes an account for an admin, or gives an existing one a new password and the admin role. */
export async function makeAdmin({ auth }: Accounts, email: string, password: string): Promise<"created" | "changed"> {
  const { internalAdapter, password: passwords } = await auth.$context;
  const found = await internalAdapter.findUserByEmail(email.toLowerCase(), { includeAccounts: true });
  if (!found) {
    await auth.api.createUser({ body: { email, password, name: email.split("@")[0]!, role: "admin" } });
    return "created";
  }
  await internalAdapter.updateUser(found.user.id, { role: "admin", banned: false, banReason: null, banExpires: null });
  await internalAdapter.updatePassword(found.user.id, await passwords.hash(password));
  await internalAdapter.deleteUserSessions(found.user.id);
  return "changed";
}
