/** Published by compose.yaml. */
export const PORTS = [3040, 3050, 5176, 3030, 3020, 3010, 3060];
/** Behind the published ones, so only the health check asks them. */
export const INNER_PORTS = [3070];
