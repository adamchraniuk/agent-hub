import { LanguageSwitch, useSay } from "language/react";
import type { ReactNode } from "react";
import { Menu, ModeSwitch } from "ui/react";
import type { AppState } from "./api";

/** Only when the editor runs alone. In the hub the page around it has all of this. */
export function TopBar({ app, title, children }: { app: AppState; title: string; children: ReactNode }) {
  const say = useSay();
  const { model, account } = app;
  return (
    <header className="top">
      <div><h1>{title}</h1><p>{children}</p></div>
      {(model.fake || !model.ready) && <span className="tag warn">{model.fake ? say("Model testowy: zapisane odpowiedzi", "Test model: saved answers") : say("Model niedostępny", "Model not available")}</span>}
      <Menu stays label={account.name}>
        <div className="settings">
          <div><small>{say("Wygląd", "Look")}</small><ModeSwitch className="seg" /></div>
          <div><small>{say("Język", "Language")}</small><LanguageSwitch className="seg" /></div>
          {model.ready && !model.fake && <p><small>Model: {model.name}</small></p>}
          <a href={account.url}>{say("Konto", "Account")}</a>
        </div>
      </Menu>
    </header>
  );
}
