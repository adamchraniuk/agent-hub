const ENTITIES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
export const escape = (text: string) => text.replace(/[&<>"']/g, (sign) => ENTITIES[sign]!);

export const page = (title: string, script: string, body: string) => `<!doctype html>
<html lang="pl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escape(title)} · Agent Hub</title>
<link rel="stylesheet" href="/assets/style.css">
<script type="module" src="/assets/${script}"></script>
</head>
<body>
<header class="brand"><span class="brand-mark" aria-hidden="true">A</span>Agent Hub</header>
${body}
</body>
</html>
`;
