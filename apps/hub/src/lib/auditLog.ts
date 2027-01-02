import { type AuditLog, openAuditLog } from "audit-log";

const shared = globalThis as typeof globalThis & { hubAuditLog?: AuditLog };
export const auditLog = () => (shared.hubAuditLog ??= openAuditLog("hub"));
