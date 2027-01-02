# Parcel analysis

A local web app for a developer's land team. You pick any parcel in Poland, by address, coordinates, number or on a map, and get a card with its exact dimensions, zoning, sources and gaps. An agent then proposes two site layouts from a skill, code checks them against the law, the plan and company standards, and you edit them, decide and export to DXF or PDF.

Demo plots, data sources with their traps, and the legal rules: [docs/data-and-rules.md](docs/data-and-rules.md).

## Run

In this folder:

```sh
bun install
cp .env.example .env      # choose a model, see below
bun run --cwd ../.. database                  # the shared Postgres, in its own terminal (the hub starts it too)
bun run --cwd ../auth admin you@example.com   # once: the first account
bun run --cwd ../auth start                   # the login, in its own terminal (the hub starts it too)
bun run dev               # http://127.0.0.1:3020
```

The page needs an account of the [system's login](../auth). Each person has their own project of a plot. The data of the plot itself is public and shared.

`MODEL=claude-code:opus`, the default, uses the Claude Code login on this computer. It needs no key, counts towards the limits of your subscription, and is only for your own local work: an app that serves other people needs an API key. `anthropic:<model>`, `google:<model>`, `openai:<model>` and `xai:<model>` use the key of that provider. The setting comes from [agent-models](../../packages/agent-models), shared with the other apps of this repository.

`MODEL=fake:demo` needs no key. It answers from saved files, only for the demo parcels, and the app shows that it is a test model.

```sh
bun run test              # geometry, card, rules, extraction, agent loop, API, exports
bun run typecheck
bun run build && bun run e2e   # the app in Chromium with the test model; first: bunx playwright install chromium
bun run pieces:sheet swing   # draws all pieces of a set to a PNG, needs no server; "surfaces" and "helpers" show what they are made of
bun run eval              # real models, costs money, writes evals/results.md
bun run eval:commands     # real model: what chat messages ask for, each twice
bun run eval:places       # real model: which place a message names, each twice
bun run eval --model fake:demo   # dry run of the eval, no key and no report file
```

`bun run eval --model claude-code:opus --runs 1` uses the Claude Code login on this computer instead of an API key. It counts towards the limits of your subscription, and the cost column shows $0.

The eval needs the key of every model in `evals/config.json`, or choose one with `--model google:gemini-4-neon`. The config also holds the prices, the number of runs and the cost limit. No new call starts above the limit.

## Path through the app

**Several plots:** a property is often more than one plot of the register. In the step **Plot**, "Add a neighbouring plot" lists the plots that touch the open one. On the map, "Several plots" marks a few of them at once. In the chat, name them in one message, write "add plot 16/10", or ask "can I join it with 16/10?"; a document that lists plots which touch opens them together. In the chat, a project that already has layouts is asked about first. In the editor the app asks when a design would end up outside the site or other zones would apply. An added plot joins it into one site: one outline, one design, and shares counted from the whole area. The old boundaries stay on the drawing as thin dashed lines. The app does not check who owns the plots. It tells when a building of the register stands on the next plot too, when a plot lies between two that you want to join, and when a plot is already in one of your sites. How a site is counted: [docs/data-and-rules.md](docs/data-and-rules.md#several-plots-as-one-site).

**All projects:** `/projects` shows the projects of the signed-in person as sheets in one scale, and a project that breaks a rule as the large one. A project can have a name, such as "House for my parents", given there or in the editor. The large sheet marks what breaks the first rule, or points to it when it lies far outside the plot. A link opens the design of the variant that is shown, and a link of a task opens the step where the task was added. A search finds a project by name, number or place. `/projects/tasks` has the tasks of all projects by date, late ones first. Done asks for a result, and a task can be brought back. The states of the rules come after the sheets: until then a project says "not counted yet". A project without saved data of its plot stays in the list and can be opened. Deleting a project is not possible yet.

**Garden:** for a parcel with a house choose the skill **Ogród**. The agent gets the aerial photo and returns a terrace, paths, beds, trees, furniture and a carport at real size. Every element has its sizes: sides, greatest length and width of irregular shapes, and height, on the drawing (zoom in for the small ones), in the list, in the PDF and in the DXF. Code refuses things of unreal size, such as a 0.5 m table. Beds have a plant list with the number and the grown width of each plant, and code checks that they fit. The agent plants only species from the database: it answers with the id of a species, a count and an optional variety, and code writes the name and the size. An unknown or hidden species goes back to the model, and one that is still wrong at the end is left out, which the design says. Plants that already grow on the plot, or that a saved garden already has, stay as they are. Furniture, gazebos, sheds and carports are **pieces**: concrete things with a name, a real size, a style and materials. The agent answers with the id of a piece, and code writes its size and height. An unknown id and a mix of more than two styles go back to the model. The Plan tab is not needed. The list of plants to buy shows a picture of each one, with its author and license.

![The garden of a demo plot in 3D](docs/garden-3d.png)

On the finished garden you can:

- **add anything from a menu**: a right click on the drawing, or **Add** in the toolbar, opens a list with a search. Plants and furnishings land where you clicked. A terrace, path, drive, bed, hedge or pond is drawn from corner to corner, parallel to the closest wall or boundary, and its corners can be pulled later. A right click on an element offers a copy, a turn by 90°, another model, the order of things that cover each other, and removal. `Ctrl`/`⌘` with D, C and V copy too, also into the other variant. With the keyboard, arrows and Enter choose the places, and Shift+F10 opens the menu of an element;
- **draw paving of any shape**: **Kostka** (Paving) in the toolbar, or the first two rows of **Add**. A surface is drawn corner by corner and is a drive, a terrace or a path. A path is drawn along its middle, with a width and with sharp or round bends, which can be changed any time later;
- **start without the agent**: **Lay out by hand** opens an empty garden with the same tools and rules. When you ask the agent for a change later, it keeps what you placed;
- **drag plants from a palette** of common species, 45 at the start, into a bed or onto the lawn. A tile without a photo shows the plant as drawn in 3D, in bloom, or in leaf when it has no showy flowers. Code sets the number and the spacing, and refuses what does not fit;
- **choose furnishings from a gallery** with a drawn picture of each piece, by kind, style, material and name in both languages, and put them on the drawing by dragging, clicking or with the keyboard. In the panel of an element the model can be changed for another one of its kind. A size may be changed by hand: the construction stretches, and posts, boards and seats keep their thickness;
- **move through the year and the years**: flowering, autumn colours, bare branches, and sizes from planting to grown;
- **see the shadow** at any hour, or the **hours of sun** in a day. Plants with clearly too much or too little sun in June are listed;
- **walk through it in 3D** (Three.js, no model), or look from above. Plants resemble the real ones, with leaves, flowers, autumn colours and bare branches, and get larger and denser with the years. All 45 starter species have a look of their own. Any other plant has the general shape of a tree, shrub, perennial or grass, and a note in the 3D view, on the tile and in the lists of plants says that it looks only approximate. Furnishings look as the chosen piece. An element of an older garden, without a piece, is drawn as the closest one of its kind by size, and the saved garden does not change;
- **show it as a photo**: an image model (`IMAGE_MODEL`) paints over the 3D view. It also gets a board that shows what each plant looks like, if it takes several pictures. Without a model, **Download the package for ChatGPT** gives one ZIP file for a chat of your own, also to a guest in the hub: `garden-view.jpg`, `plant-board.jpg` and `prompt.txt`. Unpack it and drag the files into a conversation. For a chat that takes one picture, the view and the text can be taken alone.

The drawing stays the source of truth. Growth, seasons and light needs come from the species in the database and are estimates.

Every starter species also has care data with links to their sources: soil, pH, moisture, feeding without doses, pruning, the lowest temperature it survives, and whether it is poisonous to people and to pets. That last one has four answers: yes, no, disputed (one good source warns and another says it is harmless) and unknown. Only "no" may be shown as safe. So far only the admin's screen shows these data, and the agent uses them:

- it gets the hours of sun on the plot and beside each wall of the house, and code sends back plants with clearly too much or too little of it, and beds with opposite needs (sun with shade, acid with alkaline, dry with wet). In the panel such a bed is "to verify";
- the soil counts only when the model can quote it from your words. Otherwise the design tells you to check it;
- when you mention children or pets, it replaces plants poisonous to them, unless you asked for the plant yourself, and names those that are poisonous, disputed or not known. The names come from what stands in the garden now, so they stay true after a change by hand. A plant from an old garden that is known only by a similar name is never called harmless;
- a change does not take out saved plants unless your words ask for it or need their place, and the note says what is gone or fewer;
- when you ask for a plant that is not on the list, the design says so and names the closest one;
- a change says which plants are no longer in the garden;
- questions in the chat, such as "When do I prune lavender?", are answered from these data.

What is not known about a species never blocks a design. Hardiness is used only in answers.

**Species, for an admin:** `/species` lists every species, as a table or as a gallery in which all of them stand in 3D, with one season and age for all. The page of agents in the hub links to it. An admin can:

- **edit or add** a species: names, sizes, light, flowering, colours, the shape with its settings, care data with sources, and the description. A 3D preview beside the form shows each season and age before saving. A field that is missing or wrong, a repeated Latin name and a name that already leads to another species each give a message at the field;
- **choose another photo** from the free ones on Wikimedia Commons, with its author and license. There is no upload, and no other address is accepted;
- **hide** a species: nobody can choose it any more, and gardens planted with it still show it. Somebody who has it in hand just then hears about it within a few seconds;
- **restore the starter settings** of a species that came with the system. Later corrections of the system then reach it again.

The list says who changed a species last and when. When two admins edit one species at once, the second is told, keeps what they typed and decides which version stays. A new size counts for plants planted from then on, and a new name does not cut old gardens off from their species.

The drawing of the plot stays on the screen the whole time, and five steps go with it. A tick shows which are done, and any of them can be opened at any time.

1. **Działka** (Plot): dimensions, zoning, gaps, sources. The app starts with a map: type an address, coordinates, or a precinct and a number, or click. The plot is marked, and **Analizuj tę działkę** opens it. **Inna działka** opens the map again.
2. **Plan**: the model reads the resolution. Each value has a quote and a page, and code rejects a quote that is not in the document. You confirm the values. A value that you change, or any value without a local plan, is shown as your assumption. A PDF made before you confirm says so.
3. **Zamierzenie** (Brief): what to build, your wishes, an assumed access point. The text of each skill can be read here.
4. **Projekt** (Design): two variants, first side by side with their figures (**Porównaj** shows them again), then one of them over the whole screen.
   - Drag or turn an element, or select it and type its position. Rules are checked on every move: a sign stands at the place where one is broken, and the button over the drawing says how many. **Cofnij** and **Ponów** (undo and redo) take back whole moves, until the page is closed or the design changes outside it, for example in the chat. A correction asked for in the editor is one step too. A change that could not be saved is shown as not saved and sent again; the agent does not start before it is saved.
   - A garden is drawn as a map sheet, with the plots around it in broken lines. The aerial photo is off at first and can be turned on in the layers. The heading says in one sentence what is wrong with the variant.
   - **Przesuń** (Move it) in the heading, or **Przymierz inne miejsce** (Try another place) in the panel of any element of a garden, tries another place: by dragging, with the arrows, or with a slider of the distance to the boundary. The distances and the broken rules change while it moves, and a broken outline shows where it stands now. Nothing is saved until **Przesuń tutaj** (Move it here), and **Cofnij** takes that back. When the place breaks a rule, the app offers the nearest one that fits, or says that there is none. It does not turn the element, and it says how densely it looked. Under a limit that only needs checking, such as § 11 for a shed, the element can be moved, and the app names what to check. When the project changes meanwhile, for example by the agent, the trial ends. A place fits when the move breaks nothing new and the element breaks no rule about its own place. Each limit is shown with its source: a design rule of this app is not a law.
   - **Kostka** (Paving) draws and corrects paving. Each click adds a corner. A click on the first corner closes a surface, and a second click on the last point ends a path. Then its corners can be dragged, added on a side or removed, which also works for paving that the agent or a rectangle made. Points are pulled to walls, boundaries, other paving, right angles and the direction of the house; **Przyciąganie** (Snapping) or the Alt key turns that off. The heading says how much more paving fits, counted as the rule for the green area counts it: a shared part counts once, and paving with grass in its gaps counts as paving. The limit is the one of the plot, with its source. When it is not known, the app says so and shows the area. Over the limit the app warns and still saves. With the keyboard, arrows move the aim, Enter puts a corner and K finishes. On a phone a magnifier shows what the finger covers.
   - **Rośliny** (Plants) opens a strip of plants to drag onto the drawing. **Słońce i pory roku** (Sun and seasons) shows the month, the hour, the age of the garden, shadows and hours of sun. **Spacer 3D** is the walk.
   - **Elementy** lists what stands where, the plants to buy, and which of them look only approximate in 3D. **Zmiany** lists what you changed by hand; **Dopasuj projekt do moich zmian** sends it to the agent, which keeps it and fits the rest around it. When you ask for something in words, your words win over these changes, and the app names the ones that the agent did not keep. **Więcej** has the PDF, the DXF and the picture that looks like a photo.
   - The field under the drawing takes a change in words. In the hub it is not there, because the message field of the chat does the same.
5. **Decyzja** (Decision): continue, hold or reject, with a reason. It says how many rules the chosen variant breaks. A task closes only with a result, which then shows in the first step.

Keys on the drawing: Tab goes through the elements, the arrows move the selected one by 0.5 m (with Shift by 0.1 m), R turns it by 5° (with Shift back), Delete or Backspace removes it, Ctrl or Cmd with Z undoes and with Shift and Z repeats, Escape closes what is open. The wheel, a pinch or the buttons zoom, and dragging the background moves the view.

The colours, controls and icons come from [ui](../../packages/ui), in the light and the dark mode. The layout follows the width of the editor and not of the screen, because in the hub it stands beside the chat.

## Languages

The app speaks Polish or English. The choice is one cookie for the whole system, see [language](../../packages/language), and the frame in the hub follows it too. The agent writes labels, reasons and answers in the language of the user's own words. Without such words it uses the language of the screen. A reply in the chat is wholly in the language of the message, and the steps, cards and errors around it follow the choice. Search and chat commands work in both languages. Names of rules, gaps, tasks and variants are kept in Polish and translated when they are shown (`src/lib/names.ts`). Zone names, plan titles and quotes from resolutions stay Polish. A PDF or DXF has the language that was chosen when it was made.

## How it works

```
public services ─► sources/ ─► card.ts ─► card (metres, PL-2000)
resolution PDF ─► model ─► quote check ─► you confirm ─┐
skills/<id>/SKILL.md + rules.json ─────────────────────┤
                                                       ▼
                         model ─► layout as data ─► rules/check.ts ─► variant
                           ▲                            │
                           └──── broken rules (max 3) ──┘
```

- `src/lib/geo/`: polygon operations and measurements.
- `src/lib/sources/`: ULDK, EGiB, NMT and orthophoto from GUGiK, the planning register with the drawings of plans, and one city's plan layers. Addresses taken from a register go through `publicHttp.ts`, which refuses local networks at every redirect.
- `src/lib/locate.ts`: from an address, a point or a number to a plot. In the chat the model only copies the place out of the message, and the registers search. Several matches are offered, none opens the map.
- `src/lib/agent/document.ts`: from a document to a plot. A program of its own ([documents](../../packages/documents)) opens the file, the model copies out only where the plot lies, code drops values of a wrong form and numbers that the text of the document does not have, and the registers search.
- `src/lib/rules/check.ts`: every rule. The same code runs in the agent loop and in the browser.
- `src/lib/rules/place.ts`: whether an element fits in another place, and the nearest place where it does. It compares the results of `check.ts` before and after the move and has no rules of its own. `headline.ts` makes the sentence in the heading of a garden.
- `src/lib/agent/`: zoning extraction, the layout loop, the eval. The limits of a plan are saved with the zone they are of, and `limitsNow` in `zoning.ts` says whether they still count after the plan or the zone has changed. `plants.ts` turns the plants of an answer into plants of the garden and back, and `pieces.ts` the ids of pieces into things of a real size.
- `src/lib/garden/`: plant species, their needs, spacing, growth, seasons, position of the sun and shadows. `src/components/scene3d.ts` builds the 3D garden from the same data.
- `src/lib/garden/looks/`: how plants look in 3D. `buildLook` in `look.ts` makes triangles from a species, a season state and an age, without a browser, at the size of the plant and within a budget (800 triangles, a bush with round heads 1,300, a tree 4,000; 400 plants of a mixed garden under 300,000). A species names a shape and its settings in the database. `settings.ts` describes every shape with its limits and names in both languages, `shapes.ts`, `shrubs.ts`, `trees.ts` (trees and evergreens) and `perennials.ts` (daisies, ferns, ground cover and other low plants) draw them. A species of trees in a hedge is drawn as a light shrub with leaves from the ground up. A missing or wrong look in the database gives the approximate look of `approximate.ts`. Leaves and flowers are small pictures drawn by code in `src/components/plantPictures.ts`, so nothing is downloaded, and `src/components/plants3d.ts` puts the plants into the scene as instances.
- `src/lib/garden/pieces/`: the pieces of a garden. A piece in the database names a build and its settings. `sets/<set>/builds.ts` holds the builds of a set, code that draws a thing in metres at any size, and `sets/<set>/rows.ts` its starter pieces. `kit.ts` has the parts that builds share (posts, boards, roofs with thickness, cushions, tubes, ropes, wheels, real leaves) and `surfaces.ts` the materials, whose colour and relief are drawn by code, so nothing is downloaded. The front of a piece faces south at rotation 0. `build.ts` makes the triangles without a browser (up to 3,000 a piece, sheds and gazebos 5,000), and `src/components/pieces3d.ts` puts equal pieces into the scene as instances. `drawn.ts` says what stands for an element, `placing.ts` puts a piece into a garden, and `pieces.test.ts` checks every piece: size, ground, budget, names, materials, and that no two differ only by colour or size.
- `src/lib/garden/picture.ts`: the English text for an image model: which picture is the garden to keep and which is only the board, the month, the age, the number, size, state and description of each plant, and the number, size and description of each piece. The browser draws the board (`src/components/plantBoard.ts`), a sheet of up to 25 plants: a photo with its author and license, or the drawn plant in bloom. `gardenPackage.ts` packs the files. `takesSeveralPictures` in agent-models decides whether a model gets the board. One that is not known to take several gets the view and a text without the board.
- `src/components/`: `Workspace.tsx` holds the steps, `useProject.ts` loads the project and saves it through `saveQueue.ts`, which sends one change at a time and never an older one after a newer one, `useVariant.ts` changes a variant and takes changes back (`src/lib/history.ts`). `Design.tsx` puts together the drawing, the bars, the menu under the right button (`PlanMenu.tsx`) and the panels of `panels/`. `useTrial.ts` holds a place that is only tried. `PlotScene.tsx` draws the plot for the editor and for the comparison, `Drawing.tsx` adds the pointer, the keyboard and the zoom, and `Marks.tsx` puts the rules at the places that `src/lib/rules/marks.ts` finds.
- `src/lib/garden/paving.ts`: paving drawn point by point. An element keeps its shape in `outline`, which everything reads: the drawing, 3D, the rules, the PDF and the DXF. A path also keeps its `line` (points, width, bends), and `src/lib/geo/ribbon.ts` makes the outline from it. `snapping.ts` pulls a point to walls and angles. `groundOf` in `src/lib/rules/garden.ts` counts the paved and the green area for the rules and for the numbers on the screen.
- `src/lib/garden/handmade.ts`: what a person draws, copies and puts in order by hand, and the empty garden.
- `src/lib/export/`: DXF R12 in metres of the PL-2000 zone of the plot (EPSG:2176 to 2179), PDF to scale on A3. Both name the assumptions, broken rules and rules to verify; in the DXF they are on the layer NOTES.
- `src/lib/chat/`: the answers in the hub. One that changed the project says so with `data-artifact`, so the hub keeps the plot among the artifacts and the time of the change.
- `src/lib/server/store.ts`: storage behind a small interface, Postgres, one project for each person and plot, and the plant species and the pieces, which are the same for everybody. A migration puts the 45 starter species there, and another one the starter pieces, so a new database needs no extra step. After a release a migration never changes: a correction of a starter piece is a new one. A page reads them with `/api/state`, so a change in the database shows after a reload. On the server `withCatalogue` gives one request its own lists, so all corrections of one design use the same one. The care data and the English description of each starter species, meant for an image model, come with the migration in `starterCare.ts`. A later migration corrects a starter species with `correctStarterSpecies`, which leaves alone what an admin changed. One that adds a species has to allow for an admin who already added the same Latin name.
- `src/lib/server/projects.ts`: the list of projects behind `GET /api/projects`, only from saved data and never from a map service, and `GET /api/projects/states`, which checks the rules for up to about half a second in one answer and says how many projects are left. It pauses between variants, so that other requests get in, and stops when the person leaves. `src/lib/server/states.ts` makes and remembers the checks, and the desk of the hub uses the same ones.
- `src/components/PlotsApp.tsx`: the same projects, tasks, map and editor as one page of the app in the hub, which has the addresses. `useHost.ts` talks to the hub, also from the editor in a window (`Editor.tsx`).
- `src/components/projects/`: the screens of projects and tasks. Tabs of one browser tell each other about a saved change.
- `src/lib/server/manageSpecies.ts`: what an admin does with species, behind `/api/species/manage`, `hide`, `restore` and `photos`. `src/lib/garden/speciesDraft.ts` says what is wrong with a form, in the browser and on the server, and where a species stands in the list: a narrower name before a broader one. `/api/species` and `/api/state` give everybody the species without the sources of care data. `src/components/lookStudio.ts` draws all plants of the screen, and the tiles of the palette, with one WebGL context for a page, which its users borrow through `sharedStudio.ts`. A tile keeps what the first answer about photos gave it, a photo or the drawing, until the tab with the palette is opened again, so that it does not change under the hand. Tiles are drawn when they come into view.

The model proposes positions and sizes. It never computes a dimension or ratio that the app shows. If three corrections do not fix a layout, or the provider stops answering after a first attempt, you get the best attempt with the broken rules listed.

A rule passes only when its data is there. When a source did not answer, or the layout does not give a height or windows, the rule is shown as "to verify".

**Add a skill:** create `skills/<id>/` with `SKILL.md` and `rules.json`. The names in English (`title_en`, `description_en`, `variant_1_en`, `variant_2_en`) are optional. No code change is needed for the rule types in `src/lib/rules/skillRules.ts`.

## Use from Agent Hub

[Agent Hub](../../README.md) uses this agent in its chat. This app works without it. The hub sends a signed token of the person for whom it works. A guest, who has no account, uses the agent only through the hub: its chat, and the editor in its frame.

- `GET /api/agent`: name, model state, graph of the agent and the address of the editor.
- `POST /api/agent/chat` with `{ text, last, selected, open, skills }`: one answer as an AI SDK UI message stream. `open` is the project beside the conversation. It counts only when this person has such a project. An answer that changed a project names it. `data-step` parts come while the work goes on. Each model call, also one from the editor or an eval, is saved with [model-usage](../../packages/model-usage), and the hub shows the costs.
- `GET /api/agent/waiting`: the projects of the person in which every variant breaks a rule, for the desk of the hub, with ready texts and the variant that breaks the fewest. A rule to verify does not count, so limits of an earlier plan or zone make nothing wait, and neither does a project with a decision, unless it was made for other plots. It uses only saved data: a plot without it is left out and not fetched. What the checks said is remembered in memory until a project, its plots, the species, the pieces or the skills change. A check that takes over 2 seconds ends with `{ things: [], counting: true }` and not with a part of the list, and the next question goes on from there.
- `POST /api/agent/files?name=`: a file of a message, up to 8 MB, PDF (at most 10 pages), JPEG, PNG or WebP, at most three at once. The chat then gets its number in `files`. The words of the message are done on the plot that was found. Several plots are offered to choose from, and a file without a plot opens the map. The answer says what was read, so that a wrong digit can be seen.
- `/?embed=1&at=<lng>,<lat>,<zoom>`: the map in a frame, without `at` the whole country. The picked plot goes to the hub as `{ type: "pick", parcel }`. A `data-map` part asks the hub to show it.
- `/?embed=1&parcel=<id>&variant=<n>`: the editor in a frame, with the variant to begin with, counted from 0, or the first one without it. Only the hub may show it, at the address in `HUB_URL` (`http://127.0.0.1:3040` without the setting). The setting is read when the app runs, not when it is built. When you give the hub another port, set `HUB_URL` too. The frame tells the hub which layout is open and that a change was saved, waits while the agent works on the plot, and takes the light or dark mode of the hub without loading again. An Escape that it does not need goes to the hub, which closes its window.
- `/?embed=app&tab=<tasks or new>` or `&parcel=<id>&variant=<n>&step=<step>`: all screens as one page for the [app in the hub](../hub/docs/protocol.md#a-screen-as-an-app). It hears from the hub what to show, and tells it where the person went.

A model reads what a message asks for (`COMMAND_MODEL`). Words sent by buttons are read by code. In the chat the agent goes on without asking: it accepts its own reading of the plan, says so, and the app, the PDF and the DXF keep saying that no person has checked it. It asks only before it would replace a layout that the user changed by hand, also when the agent has changed it since, and when the parameters of the plan were changed by hand while it was reading the plan.

## Limits

- Dimensions come from public register geometry. They are not a survey, and a licensed surveyor must confirm them.
- "Meets the checked rules" is not legal compliance. The app lists what it does not check, such as fire safety, sunlight and utilities.
- Few cities publish zones as data. Elsewhere a model reads the zone symbol and the building lines from the official drawing of the plan. That is a reading, not a register entry: the card says so and shows the drawing as a layer to compare. In a check of 20 plots in Szczecin it named the right zone for 17, left 2 open and gave only a road zone for 1 (Sonnet, compared by eye). Where the drawing cannot be downloaded or read, you type the symbol in the **Plan** tab, and until then the app uses the general plan.
- Shadows assume flat ground. Building heights are assumed from the number of storeys, and trees outside the design are not known.
- Some counties do not publish which plots are roads. Then the app takes the axis of the street from the address register: 14 of 15 plots picked this way were roads, but only 14 of 31 roads were found (6 towns, 2026-12-29). When it finds none, you point to the access.
- "No local plan" is said only when the municipality has entered plans in the national register. Otherwise the card asks to check with the municipality.
- The building register can lag behind reality. New houses may be on the photo and not in the data.
- Drawings of plans are read when they are packed with LZW, Deflate or JPEG, or not packed, with 8 bits for a color. One is refused when the area around the plot takes more than 400 MB unpacked, or when it is saved as a single tile of more than 16 MB.
- Resolutions and drawings of plans are read only from public `https` addresses, also after a redirect. A resolution may have 80 MB.
- A saved layout holds at most 70 elements, 4000 corners, 6000 crossings of their sides and 12,000 plants, so that a check takes about a second at most. When the agent makes a larger one, code sends it back to be made simpler.
- One person can have six tasks for the agent at once, and twenty people can have tasks at the same time; the next task is refused until one ends. One person has at most four questions to the model at a time and all people together eight; more of them wait, and the chat says so. Short questions, such as reading a message, have four places of their own. `.env.example` lists the settings.
- One person can have projects of 100 plots (`MAX_PROJECTS`). A plot that you only look at does not count.
- One person can load new plots or refresh them 20 times in 10 minutes.
- Exemptions that depend on the case are shown as "to verify".
- Demo parcels use saved data until you refresh them. Other parcels are saved after the first fetch, with the gaps they had. Refresh to try the missing sources again.
- Terms of use of the city services were not found. Check them before you publish an app that uses them.
- The resolution text, the parcel geometry, your brief, the part of the plan's drawing around the plot (to `DRAWING_MODEL`) and, for a garden, the aerial photo go to the model provider in `MODEL`. A realistic picture sends the 3D view, the list of plants and the board of plants to `IMAGE_MODEL`. Neither these nor the package for a chat contain the address, the number of the plot, the names of beds and buildings, your wishes or your name. Parcel ids, addresses and coordinates go to the public services, names of garden plants go to Wikimedia Commons and Wikipedia, an admin who chooses a photo loads the offered ones straight from Wikimedia, and the overview map comes from OpenStreetMap.
- A file added in the chat goes whole to the model provider (to `DRAWING_MODEL`), also with the names of owners that stand in it. The app asks only for the place of the plot, keeps the file in memory until it is read, an hour at most, and never writes it down. Small print on a scan of a large map can be too small to read, and a map that does not say which plot it is about gives none.
- An element that you removed by hand can come back after a new request when the agent gives it another id and names it in the other language.
- A path drawn as a line may cross itself, but it cannot go around a piece of lawn, because one element has no hole. Draw it as two paths. When the agent reshapes a path after a request in words, the path comes back with corners and no width or bends of its own. The app says which path it is, and **Cofnij** brings it back whole. After a request in the chat the answer says it too, but the change cannot be taken back there.
- The app listens only on 127.0.0.1.

## License

Code: [MIT](../../LICENSE). The files in `fixtures/` come from public registers (GUGiK, the planning register, the gazette of the West Pomeranian province and the plan drawings of the city of Szczecin) and keep the terms of their sources.
