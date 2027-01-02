import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

const VERSION = 1;
const KEY_ID = 8;
const NONCE = 12;
const TAG = 16;
const HEAD = 1 + KEY_ID + NONCE;
export const KEY_BYTES = 32;

export class AnotherKey extends Error {
  constructor() {
    super("The value was sealed with another key");
  }
}

/** Seals values with AES-256-GCM. `place` is a part of the seal, so a value moved to another place does not open. */
export class Safe {
  private readonly id: Buffer;

  constructor(private readonly key: Buffer) {
    if (key.length !== KEY_BYTES) throw new Error(`A key has ${KEY_BYTES} bytes`);
    this.id = createHash("sha256").update("agent-hub key id").update(key).digest().subarray(0, KEY_ID);
  }

  seal(place: string, value: Uint8Array): Buffer {
    const head = Buffer.concat([Buffer.from([VERSION]), this.id, randomBytes(NONCE)]);
    const cipher = createCipheriv("aes-256-gcm", this.key, head.subarray(1 + KEY_ID), { authTagLength: TAG });
    cipher.setAAD(Buffer.concat([head, Buffer.from(place)]));
    return Buffer.concat([head, cipher.update(value), cipher.final(), cipher.getAuthTag()]);
  }

  open(place: string, sealed: Uint8Array): Buffer {
    const all = Buffer.from(sealed);
    if (all.length < HEAD + TAG || all[0] !== VERSION) throw new Error("This is not a sealed value");
    if (!this.fits(all)) throw new AnotherKey();
    const head = all.subarray(0, HEAD);
    const decipher = createDecipheriv("aes-256-gcm", this.key, head.subarray(1 + KEY_ID), { authTagLength: TAG });
    decipher.setAAD(Buffer.concat([head, Buffer.from(place)]));
    decipher.setAuthTag(all.subarray(-TAG));
    return Buffer.concat([decipher.update(all.subarray(HEAD, -TAG)), decipher.final()]);
  }

  fits(sealed: Uint8Array): boolean {
    return this.id.equals(Buffer.from(sealed).subarray(1, 1 + KEY_ID));
  }
}
