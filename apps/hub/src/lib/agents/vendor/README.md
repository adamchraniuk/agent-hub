# Copies from northdesk-sales-assistant

The order cards and Northdesk's own stream use the types and pure functions of that agent. Do not edit the copies: change the source and copy again. `vendor.test.ts` fails when a copy differs from its source in anything but the imports.

| Folder | Source |
|---|---|
| `northdesk/` | `apps/northdesk-sales-assistant`: `shared/types.ts`, `web/src/salesChat.ts`, `format.ts`, `refusal.ts` |

The other agents send ready cards over the common protocol, so nothing of theirs is copied here.
