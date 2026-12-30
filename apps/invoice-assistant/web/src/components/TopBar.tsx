import { LanguageSwitch, useSay } from "language/react";
import { Menu, ModeSwitch } from "ui/react";

/** Only when the screen stands alone. In the hub the page around it has all of this. */
export function TopBar() {
  const say = useSay();
  return (
    <header className="top">
      <h1>{say("Asystent faktur", "Invoice assistant")}</h1>
      <Menu stays label={say("Ustawienia", "Settings")}>
        <div className="settings">
          <div><small>{say("Wygląd", "Look")}</small><ModeSwitch className="seg" /></div>
          <div><small>{say("Język", "Language")}</small><LanguageSwitch className="seg" /></div>
        </div>
      </Menu>
    </header>
  );
}
