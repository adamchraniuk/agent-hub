import { LanguageSwitch, useSay } from "language/react";
import type { ReactNode } from "react";
import { Menu, ModeSwitch } from "ui/react";

export function AccountMenu({ account, children }: { account: { name: string; url: string }; children?: ReactNode }) {
  const say = useSay();
  return (
    <Menu stays label={account.name}>
      <div className="settings">
        <div><small>{say("Wygląd", "Look")}</small><ModeSwitch className="seg" /></div>
        <div><small>{say("Język", "Language")}</small><LanguageSwitch className="seg" /></div>
        {children}
        <a href={account.url}>{say("Konto", "Account")}</a>
      </div>
    </Menu>
  );
}
