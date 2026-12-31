import type { Change, CheckWarning, CorrectResult, TranslateResult } from "../../shared/types.ts";
import { anchorNode, anchorRect, anchorSegments, canReplace, correctedAnchor, replaceAnchor, type Anchor, type Replacement } from "./anchor.ts";
import { say } from "./language.ts";
import { lookOf } from "./look.ts";
import { clamp, createOverlay, showOverlay, topFor } from "./overlay.ts";

async function copy(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const area = document.createElement("textarea");
    area.value = text;
    area.style.cssText = "position:fixed;top:0;left:0;opacity:0";
    document.body.append(area);
    area.select();
    const copied = document.execCommand("copy");
    area.remove();
    return copied;
  }
}

const LANGUAGE_LABELS = { pl: "PL", en: "EN" } as const;

function describeWarning(warning: CheckWarning): string {
  const labels = { number: say("liczba", "number"), url: say("adres", "address"), email: "e-mail", term: say("termin", "term"), format: say("formatowanie", "formatting") };
  if (warning.kind === "format") return labels.format;
  return `${labels[warning.kind]} ${say(`„${warning.value}”`, `“${warning.value}”`)}`;
}

const BUBBLE_WIDTH = 380;

const STYLE = `
  :host { all: initial; }
  ${lookOf(".bubble")}
  .bubble {
    box-sizing: border-box; width: min(${BUBBLE_WIDTH}px, calc(100vw - 16px)); padding: 12px 14px;
    background: var(--bg); color: var(--ink); border: 1px solid var(--edge); border-radius: var(--r3);
    box-shadow: var(--lift); font: var(--t2)/1.45 var(--font);
  }
  header { display: flex; align-items: center; gap: 8px; margin-bottom: 8px; font-size: var(--t1); color: var(--soft); }
  header strong { color: var(--ink); }
  .direction { margin-left: auto; font-weight: 600; }
  button {
    box-sizing: border-box; min-height: var(--ctl-s); padding: 0 12px; border: 1px solid var(--edge); border-radius: var(--r2);
    background: var(--raise); color: var(--ink); font: inherit; cursor: pointer;
  }
  button:hover:not(:disabled) { border-color: var(--act); color: var(--act-2); }
  button.primary { background: var(--act); border-color: var(--act); color: var(--on-act); font-weight: 600; }
  button.primary:hover:not(:disabled) { background: var(--act-2); border-color: var(--act-2); color: var(--on-act); }
  button:disabled { border-style: dashed; background: transparent; color: var(--soft); font-weight: 400; cursor: not-allowed; }
  button.close { min-width: var(--ctl-s); padding: 0; border-color: transparent; background: none; color: var(--soft); font-size: 18px; line-height: 1; }
  :focus-visible { outline: var(--ring) solid var(--act); outline-offset: 2px; }
  a { color: var(--act); }
  .text { white-space: pre-wrap; overflow-wrap: anywhere; max-height: 240px; overflow: auto; }
  .muted { color: var(--soft); }
  .error { color: var(--bad); }
  .note, .warning { margin-top: 8px; padding: 8px 10px; border-radius: var(--r2); }
  .note { background: var(--side); }
  .warning { background: var(--bad-bg); color: var(--bad); }
  .actions { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-top: 10px; }
  .changes { margin: 10px 0 0; padding: 0; list-style: none; max-height: 200px; overflow: auto; }
  .changes label { display: flex; gap: 8px; padding: 6px 0; border-top: 1px solid var(--line); cursor: pointer; }
  .changes label.blocked { padding-inline: 8px; border-radius: var(--r2); background: var(--warn-bg); color: var(--warn); cursor: default; }
  .changes input { flex: none; margin: 3px 0 0; accent-color: var(--act); }
  .changes .reason { font-size: var(--t1); color: var(--soft); }
  .changes .blocked :is(.reason, del, ins) { color: inherit; }
  del { color: var(--bad); }
  ins { color: var(--ok); font-weight: 600; text-underline-offset: 3px; }
  .status { font-size: var(--t1); color: var(--soft); }
`;

/** Shows where an insertion goes: a lone comma in the list would not say it. */
function precedingWord(anchor: Anchor, change: Change): string {
  const segment = (anchorSegments(anchor) ?? [anchor.text])[change.segment] ?? "";
  return segment.slice(0, change.start).match(/\S+\s*$/)?.[0] ?? "";
}

export class Bubble {
  private readonly host: HTMLElement;
  private readonly root: ShadowRoot;
  private readonly onKey = (event: KeyboardEvent) => {
    if (event.key === "Escape") this.close();
  };

  constructor(
    private readonly anchor: Anchor | undefined,
    private readonly onClose: () => void,
  ) {
    ({ host: this.host, root: this.root } = createOverlay("absolute"));
    showOverlay(this.host, anchorNode(this.anchor));
    document.addEventListener("keydown", this.onKey, true);
  }

  close(): void {
    document.removeEventListener("keydown", this.onKey, true);
    this.host.remove();
    this.onClose();
  }

  showLoading(label: string): void {
    this.render([this.paragraph(label, "muted")]);
  }

  showError(message: string, login?: string): void {
    const parts: HTMLElement[] = [this.paragraph(message, "error")];
    if (login) {
      const link = document.createElement("a");
      Object.assign(link, { href: login, target: "_blank", rel: "noopener", textContent: say("Otwórz logowanie", "Open the login page") });
      parts.push(link);
    }
    this.render(parts);
  }

  showTranslation(result: TranslateResult): void {
    if (result.status === "unsupported_language") return this.showUnsupported();
    const direction = `${LANGUAGE_LABELS[result.sourceLanguage]} → ${LANGUAGE_LABELS[result.targetLanguage]}`;
    const parts: HTMLElement[] = [this.paragraph(result.translation, "text")];
    if (result.notes) parts.push(this.paragraph(say(`Uwaga: ${result.notes}`, `Note: ${result.notes}`), "note"));
    if (result.warnings.length > 0) {
      const missing = result.warnings.map(describeWarning).join(", ");
      parts.push(this.paragraph(say(`Sprawdź tłumaczenie, brakuje w nim: ${missing}. Zastąpienie jest wyłączone.`, `Check the translation. It lacks: ${missing}. Replacing is turned off.`), "warning"));
    }
    const replacement = (): Replacement => ({ text: result.translation, segments: result.segments });
    parts.push(this.actions(replacement, result.warnings.length === 0).element);
    this.render(parts, direction);
  }

  showCorrection(result: CorrectResult): void {
    if (result.status === "unsupported_language") return this.showUnsupported();
    const direction = LANGUAGE_LABELS[result.language];
    const notes = result.notes ? [this.paragraph(say(`Uwaga: ${result.notes}`, `Note: ${result.notes}`), "note")] : [];
    if (result.changes.length === 0 || !this.anchor) {
      this.render([this.paragraph(say("Nie znaleziono błędów.", "No mistakes found."), "muted"), ...notes], direction);
      return;
    }

    const anchor = this.anchor;
    const accepted = new Set(result.changes.filter((change) => change.warnings.length === 0));
    const replacement = (): Replacement => correctedAnchor(anchor, [...accepted]);
    const preview = this.paragraph(replacement().text, "text");
    const { element: actions, replaceButton } = this.actions(replacement, true);

    const list = document.createElement("ul");
    list.className = "changes";
    for (const change of result.changes) {
      list.append(
        this.changeRow(change, precedingWord(anchor, change), (checked) => {
          if (checked) accepted.add(change);
          else accepted.delete(change);
          preview.textContent = replacement().text;
          if (replaceButton) replaceButton.disabled = accepted.size === 0;
        }),
      );
    }
    if (replaceButton) replaceButton.disabled = accepted.size === 0;
    this.render([preview, list, ...notes, actions], direction);
  }

  private showUnsupported(): void {
    this.showError(say("Obsługujemy tylko polski i angielski. Ten tekst zostaje bez zmian.", "Only Polish and English are supported. This text stays unchanged."));
  }

  private changeRow(change: Change, preceding: string, onToggle: (checked: boolean) => void): HTMLElement {
    const blocked = change.warnings.length > 0;
    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.checked = !blocked;
    checkbox.disabled = blocked;
    checkbox.addEventListener("change", () => onToggle(checkbox.checked));

    const edit = document.createElement("div");
    if (!change.before) edit.append(preceding);
    if (change.before) edit.append(this.edit("del", change.before));
    if (change.before && change.after) edit.append(" → ");
    if (change.after) edit.append(this.edit("ins", change.after));
    const reason = blocked ? say(`Zablokowana, bo gubi: ${change.warnings.map(describeWarning).join(", ")}`, `Blocked, because it loses: ${change.warnings.map(describeWarning).join(", ")}`) : change.reason;
    const description = document.createElement("div");
    description.append(edit, this.paragraph(reason, "reason"));

    const label = document.createElement("label");
    if (blocked) label.className = "blocked";
    label.append(checkbox, description);
    const row = document.createElement("li");
    row.append(label);
    return row;
  }

  private edit(tag: "del" | "ins", text: string): HTMLElement {
    const element = document.createElement(tag);
    element.textContent = text.trim() === "" ? "␣" : text;
    return element;
  }

  private actions(
    replacement: () => Replacement,
    allowReplace: boolean,
  ): { element: HTMLElement; replaceButton?: HTMLButtonElement } {
    const element = document.createElement("div");
    element.className = "actions";
    const status = this.paragraph("", "status");
    const anchor = this.anchor;
    let replaceButton: HTMLButtonElement | undefined;
    if (anchor && allowReplace && canReplace(anchor)) {
      replaceButton = this.button(say("Zastąp", "Replace"), true, () => {
        const outcome = replaceAnchor(anchor, replacement());
        if (!outcome.replaced) status.textContent = outcome.problem;
        else if (outcome.undo) this.showReplaced(outcome.undo);
        else this.close();
      });
      element.append(replaceButton);
    } else if (anchor?.kind === "page" && anchor.insideEditable) {
      status.textContent = say("Tego zaznaczenia nie da się podmienić: skopiuj i wklej ręcznie.", "This selection cannot be replaced. Copy the result and paste it yourself.");
    }
    element.append(
      this.button(say("Kopiuj", "Copy"), false, async () => {
        status.textContent = (await copy(replacement().text)) ? say("Skopiowano.", "Copied.") : say("Nie udało się skopiować.", "Copying failed.");
      }),
      status,
    );
    return { element, replaceButton };
  }

  private showReplaced(undo: () => boolean): void {
    const element = document.createElement("div");
    element.className = "actions";
    const status = this.paragraph("", "status");
    element.append(
      this.button(say("Cofnij", "Undo"), false, () => {
        if (undo()) this.close();
        else status.textContent = say("Tekst się zmienił, nie można cofnąć.", "The text has changed, so this cannot be undone.");
      }),
      status,
    );
    this.render([this.paragraph(say("Zastąpiono z zachowaniem formatowania.", "Replaced, with the formatting kept."), "muted"), element]);
  }

  private render(parts: HTMLElement[], direction = ""): void {
    const style = document.createElement("style");
    style.textContent = STYLE;
    const box = document.createElement("div");
    box.className = "bubble";
    box.setAttribute("role", "dialog");
    box.setAttribute("aria-label", "Writing Assistant");

    const header = document.createElement("header");
    const title = document.createElement("strong");
    title.textContent = "Writing Assistant";
    const directionLabel = this.paragraph(direction, "direction");
    const close = this.button("×", false, () => this.close());
    close.className = "close";
    close.setAttribute("aria-label", say("Zamknij", "Close"));
    header.append(title, directionLabel, close);

    box.append(header, ...parts);
    this.root.replaceChildren(style, box);
    this.position();
  }

  private position(): void {
    const rect = anchorRect(this.anchor);
    const left = clamp(rect.left, BUBBLE_WIDTH, innerWidth);
    this.host.style.top = `${topFor(rect, this.host.offsetHeight, innerHeight) + scrollY}px`;
    this.host.style.left = `${left + scrollX}px`;
  }

  private paragraph(text: string, className: string): HTMLElement {
    const element = document.createElement("div");
    element.className = className;
    element.textContent = text;
    return element;
  }

  private button(label: string, primary: boolean, onClick: () => void): HTMLButtonElement {
    const element = document.createElement("button");
    element.type = "button";
    element.textContent = label;
    if (primary) element.className = "primary";
    // Keeps the page's focus and selection while the bubble is clicked.
    element.addEventListener("mousedown", (event) => event.preventDefault());
    element.addEventListener("click", (event) => {
      if (event.isTrusted) onClick();
    });
    return element;
  }
}
