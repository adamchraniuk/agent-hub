/** The only page that may show the editor in a frame and talk to it. The login service reads the same setting. */
export const hubOrigin = () => new URL(process.env.HUB_URL?.trim() || "http://127.0.0.1:3040").origin;
