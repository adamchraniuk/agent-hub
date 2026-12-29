import { resolve } from "node:path";

export const AUTH = "http://127.0.0.1:3044";
export const ADMIN = "szef@example.com";
export const USER = "ola@example.com";
export const PASSWORD = "haslo do testow";
export const ADMIN_STATE = "test-results/admin.json";
export const AUTH_ENV = { AUTH_URL: AUTH, AUTH_DB: resolve("test-results/auth.sqlite"), AUTH_SERVICE_KEY: "test-key" };
