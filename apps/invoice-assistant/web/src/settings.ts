const read = (name: string, fallback: string) => process.env[name]?.trim() || fallback;

export const apiUrl = () => read("INVOICES_API_URL", "http://127.0.0.1:3070");
/** The only page that may show the screen in a frame. The login service reads the same setting. */
export const hubOrigin = () => new URL(read("HUB_URL", "http://127.0.0.1:3040")).origin;
export const authUrl = () => read("AUTH_URL", "") || undefined;
