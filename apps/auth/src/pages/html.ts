import type { Identity } from "auth-client";
import { LANGUAGES, say, spoken } from "language";
import type { Mode } from "ui";
import { type IconName, ICONS } from "ui/icons";

const ENTITIES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
export const escape = (text: string) => text.replace(/[&<>"']/g, (sign) => ENTITIES[sign]!);
export const icon = (name: IconName) => `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="${ICONS[name]}"/></svg>`;

export const passwordField = (label: string, attributes: string) => `<div class="secret">
<label class="f">${label}<input name="password" type="password" required ${attributes}></label>
<button type="button" class="txt" data-show>${say("Pokaż hasło", "Show the password")}</button>
</div>`;

const pressed = (is: boolean) => `aria-pressed="${is}"`;
const modes = (mode?: Mode) => ([["light", say("Jasny", "Light")], ["dark", say("Ciemny", "Dark")]] as const).map(([id, name]) => `<button type="button" data-mode-of="${id}" ${pressed(id === mode)}>${name}</button>`).join("");
const languages = () => LANGUAGES.map((l) => `<button type="button" lang="${l}" data-language="${l}" aria-label="${{ pl: "Polski", en: "English" }[l]}" ${pressed(l === spoken())}>${l.toUpperCase()}</button>`).join("");

interface Page {
  title: string;
  script: "bar" | "login" | "people";
  /** What the person chose. Without it the system decides. */
  mode?: Mode;
  main: string;
  /** Shown in the menu of a page that is not about the account itself. */
  who?: Identity;
  /** In the bar, beside the name of the system. */
  link?: string;
}

export const page = ({ title, script, mode, main, who, link = "" }: Page) => `<!doctype html>
<html lang="${spoken()}"${mode ? ` data-mode="${mode}"` : ""}>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escape(title)} · Agent Hub</title>
<link rel="stylesheet" href="/assets/style.css">
<script type="module" src="/assets/${script}.js"></script>
</head>
<body>
<header class="top">
<b>Agent Hub</b>${link}
<details class="menu"><summary>${icon("account")}${who ? say("Konto", "Account") : say("Ustawienia", "Settings")}</summary><div>
${who ? `<p>${escape(who.name)}</p><a href="/login?to=%2Faccounts">${say("Konto i wylogowanie", "Account and sign out")}</a>` : ""}
<div><small>${say("Wygląd", "Look")}</small><span class="seg" role="group" aria-label="${say("Tryb", "Mode")}">${modes(mode)}</span></div>
<div><small>${say("Język", "Language")}</small><span class="seg" role="group" aria-label="Język / Language">${languages()}</span></div>
</div></details>
</header>
${main}
</body>
</html>
`;
