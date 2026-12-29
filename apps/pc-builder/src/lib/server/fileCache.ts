import { readFile, stat } from "node:fs/promises";

/** Reads a file again only when it has changed. */
export function cachedFile<T>(file: string, parse: (text: string) => T): () => Promise<T> {
  let kept: { version: string; value: T } | undefined;
  return async () => {
    const { mtimeMs, size } = await stat(file);
    const version = `${mtimeMs} ${size}`;
    if (kept?.version !== version) kept = { version, value: parse(await readFile(file, "utf8")) };
    return kept.value;
  };
}
