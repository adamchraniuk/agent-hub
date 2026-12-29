# language

Polish or English, chosen once for the whole system. The choice is the cookie `agent-hub.language`, which the browser sends to every app on this host. Without it the browser's own language counts. A program that asks for nothing gets Polish.

Both texts stand in the code side by side, so neither can be forgotten:

```ts
say("Nowa rozmowa", "New conversation")
```

| Where | How |
|---|---|
| Server | `inLanguage(languageOf(request.headers), work)` once for each request or task, then `say` anywhere inside |
| Call to another app | add `languageHeaders()` |
| React, also drawn on a server | `LanguageProvider` in the layout, `useSay()` in a component, `LanguageSwitch` for the buttons |
| Only in the browser | `say`, which reads `<html lang>`. A page without a server sets that itself with `browserLanguage()` |

- An agent answers a person in the language of their message. The choice is for screens, statuses, errors and the names of steps.
- Texts inside graphs are always in English.
- Saved steps and errors stay in the language in which they were written.
