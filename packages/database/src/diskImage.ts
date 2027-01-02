import { execFile } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdtempSync, rmdirSync } from "node:fs";
import { tmpdir, userInfo } from "node:os";
import { join } from "node:path";

const SERVICE = "agent-hub backup";
const LARGEST = "50g";
const NOT_FOUND = 44;

function run(program: string, args: string[], input = ""): Promise<string> {
  return new Promise((done, fail) => {
    const child = execFile(program, args, { maxBuffer: 2 ** 24 }, (error, out, said) => (error ? fail(Object.assign(new Error(`${program} ${args[0]}: ${said.trim() || error.message}`), { code: error.code })) : done(out)));
    child.stdin!.on("error", () => {});
    child.stdin!.end(input);
  });
}

const savedPassword = () =>
  run("security", ["find-generic-password", "-a", userInfo().username, "-s", SERVICE, "-w"]).then((text) => text.trim(), (error: { code?: number }) => {
    if (error.code === NOT_FOUND) return null;
    throw error;
  });

/** From the keychain of this Mac. Made up with the first backup. */
export async function backupPassword({ create }: { create: boolean }): Promise<string> {
  const saved = await savedPassword();
  if (saved) return saved;
  if (!create) throw new Error(`W pęku kluczy nie ma hasła „${SERVICE}”. Podaj je w BACKUP_PASSWORD.`);
  const made = randomBytes(24).toString("hex");
  // Through the input, because other programs can see the arguments.
  await run("security", ["-i"], `add-generic-password -a "${userInfo().username}" -s "${SERVICE}" -w ${made}\n`);
  if ((await savedPassword()) !== made) throw new Error("Nie udało się zapisać hasła w pęku kluczy, więc kopia nie powstała.");
  return made;
}

export async function createImage(file: string, password: string): Promise<void> {
  await run("hdiutil", ["create", "-quiet", "-size", LARGEST, "-type", "SPARSE", "-fs", "APFS", "-volname", "agent-hub", "-encryption", "AES-256", "-stdinpass", file], password);
}

/** Opens an encrypted image for the time of the work. */
export async function inImage<T>(file: string, password: string, { readOnly }: { readOnly: boolean }, work: (folder: string) => Promise<T>): Promise<T> {
  const folder = mkdtempSync(join(tmpdir(), "agent-hub-image-"));
  try {
    await run("hdiutil", ["attach", "-quiet", "-stdinpass", "-nobrowse", "-owners", "on", "-mountpoint", folder, ...(readOnly ? ["-readonly"] : []), file], password);
    try {
      return await work(folder);
    } finally {
      await run("hdiutil", ["detach", "-quiet", folder]).catch(() => run("hdiutil", ["detach", "-quiet", "-force", folder]));
    }
  } finally {
    rmdirSync(folder);
  }
}
