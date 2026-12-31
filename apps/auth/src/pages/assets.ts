import { basename, dirname, join } from "node:path";

export type Asset = { type: string; body: Buffer };

/**
 * The styles, scripts and font of the pages, made in memory at the start from the shared `ui` and `language`.
 * So there is no build step, and only what is in this map can be served.
 */
async function build(): Promise<Map<string, Asset>> {
  const assets = new Map<string, Asset>();
  const reading: Promise<unknown>[] = [];
  const { outputs } = await Bun.build({
    entrypoints: ["style.css", "bar.ts", "login.ts", "people.ts"].map((name) => join(import.meta.dir, "browser", name)),
    target: "browser",
    plugins: [{
      name: "font",
      setup(bundle) {
        // Bun would put the font into the styles as data:, which the policy of the pages does not allow.
        bundle.onResolve({ filter: /\.woff2$/ }, ({ path, importer }) => {
          const name = basename(path);
          reading.push(Bun.file(Bun.resolveSync(path, dirname(importer))).bytes().then((bytes) => assets.set(name, { type: "font/woff2", body: Buffer.from(bytes) })));
          return { path: `/assets/${name}`, external: true };
        });
      },
    }],
  });
  for (const file of outputs) assets.set(basename(file.path), { type: file.type, body: Buffer.from(await file.arrayBuffer()) });
  await Promise.all(reading);
  return assets;
}

export const ASSETS = await build();
