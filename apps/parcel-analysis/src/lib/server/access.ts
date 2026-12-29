import { type Auth, createAuth } from "auth-client";

const shared = globalThis as typeof globalThis & { parcelAuth?: Auth };
export const auth = () => (shared.parcelAuth ??= createAuth({ url: process.env.AUTH_URL?.trim() || undefined }));
