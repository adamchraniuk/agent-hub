# ui

The look of every app: colours for the light and the dark mode, type, spacing and controls. The font is in the package, so no page asks another server for it.

| What | How |
|---|---|
| Styles | import `ui/style.css` in the layout, before the app's own styles |
| Only the variables | `ui/tokens.css` |
| A sheet of paper on the desk, a stamp and a note in its margin | `ui/paper.css`, after `ui/style.css`: `doc`, `stamp`, `margin` |
| Notes level with their places in a text, with lines to them on a wide page and as strips under it on a narrow one | the classes `margined` and `spread` of `ui/paper.css` with `useMargin(ref)` from `ui/react`. A place has `data-of`, its note `data-note` and an `h3`. The invoices and the corrected texts use it |
| Mode on a server | `<html data-mode={modeOf(headers)}>` |
| Mode in a page that no server draws | `applyMode()` from `ui/browser` before the first drawing |
| Hearing a change of the mode, e.g. to tell a page in a frame | `watchMode()` from `ui/browser` |
| The buttons of the mode | `ModeSwitch` from `ui/react` |
| A menu that a click outside, Escape or a choice closes | `Menu` from `ui/react` |
| Text that is not saved: the browser asks before the page closes | `useUnsaved(typed)` from `ui/react`, or `holdUnsaved()`, `isUnsaved()` and `watchUnsaved()` from `ui/browser` |
| Icons | `Icon` from `ui/react`, drawn in the colour of the text |
| The same in an app without React | `followMode()` for the buttons of the mode, `closeMenu()` for a menu, both from `ui/browser`, and the paths of the icons from `ui/icons`. Northdesk's panel has small Vue components on top of them |
| Tabs, segments, menus, tags, notes | classes in `style.css`: `tabs`, `seg`, `menu`, `tag`, `issue` |
| Two things side by side | a table with the class `compare` in a box with `compare-in`. In a narrow box the name of a row stands above its cells, so write out the roles of the table. The head stays in sight. In a scrolled box with a padding at the top, set `--stick` to minus that padding. `--columns` says how many are compared when it is not two |

The mode is the choice of the person, kept in the cookie `agent-hub.mode`, which the browser sends to every app on this host. Without it the system decides.

- A colour is always a variable, and each has both modes in one place. A test checks that text and borders of controls can be seen in both.
- `--desk`, `--on-desk`, `--paper`, `--thread`, `--mark` and `--note` are the colours of a desk with papers on it: the ground, the text straight on it, a sheet, the thread between things, a marker and a note in the margin. `--thread` is too bright for text on paper, so use `--thread-ink` there. The hub stands on them, and so do the list and the documents of the invoices. The other screens of the agents keep the other colours.
- `--d-…` are the colours of a plot seen from above.
