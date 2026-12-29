import { LANGUAGES, say, spoken } from "language";

const ENTITIES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
export const escape = (text: string) => text.replace(/[&<>"']/g, (sign) => ENTITIES[sign]!);

export const page = (title: string, script: string, body: string) => `<!doctype html>
<html lang="${spoken()}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escape(title)} · Agent Hub</title>
<link rel="stylesheet" href="/assets/style.css">
<script type="module" src="/assets/language.js"></script>
<script type="module" src="/assets/${script}"></script>
</head>
<body>
<header class="brand"><span class="brand-mark" aria-hidden="true">A</span>Agent Hub<span class="languages" role="group" aria-label="${say("Język", "Language")}">${LANGUAGES.map((l) => `<button type="button" lang="${l}" data-language="${l}" aria-label="${{ pl: "Polski", en: "English" }[l]}" aria-pressed="${l === spoken()}">${l.toUpperCase()}</button>`).join("")}</span></header>
${body}
</body>
</html>
`;
