import { INNER_PORTS, PORTS } from "./ports";

const answers = await Promise.all([...PORTS, ...INNER_PORTS].map((port) => fetch(`http://127.0.0.1:${port}/`, { redirect: "manual" }).then(({ status }) => status < 500, () => false)));
process.exit(answers.every(Boolean) ? 0 : 1);
