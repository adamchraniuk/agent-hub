export const CHAT_OBSERVER = Symbol("CHAT_OBSERVER");
/** Signs the confirmation cards. It is new at each start, so a card from before a restart is refused. */
export const APPROVAL_SECRET = Symbol("APPROVAL_SECRET");
/** Names cartridge codes for an unknown device; the chat model does it unless something else is provided. */
export const CARTRIDGE_HINT = Symbol("CARTRIDGE_HINT");
