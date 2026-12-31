# documents

Opens a PDF or a picture that somebody sent. A page with text gives its text, with the columns marked by " | ". A page without it gives a JPEG for a model. With `sheets`, a page larger than A4 that has text gives both, because on a map the place of a number matters too.

```ts
import { NotOpened, openDocument, typeOf } from "documents";

const type = typeOf(content);      // by the content, not by the name
const pages = await openDocument(program, content, type, { maxPages: 10 }, signal);
```

- **The file is opened in a program of its own** (`src/program.ts`), without settings or keys. A file made to break its reader takes only that program down, and one that never ends is stopped after 40 seconds. It needs `bun` in the `PATH`.
- **`program` is the path of `documents/program`.** An app on Bun gets it with `import.meta.resolve`, an app built by Next.js from its `node_modules`, because the bundler moves modules.
- **A file that does not open** throws `NotOpened` with `refusal`: `broken`, `locked`, `long`, `large` or `slow`. The app says it in its own words.
- **The app limits how many are open at once.** A large scan takes a lot of memory.
