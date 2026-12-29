import { type Auth, createAuth } from "auth-client";

const shared = globalThis as typeof globalThis & { pcAuth?: Auth };
export const auth = () => (shared.pcAuth ??= createAuth({ url: process.env.AUTH_URL?.trim() || undefined }));
