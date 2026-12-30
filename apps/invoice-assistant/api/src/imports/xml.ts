import { SaxesParser } from "saxes";
import { refuse } from "./source.ts";

export interface Element {
  name: string;
  children: Element[];
  text: string;
}

/** The deepest place in FA(3) is at 7. Each level makes looking up a namespace slower. */
const MAX_DEPTH = 20;

/** Only names from this namespace count. Nothing outside the document is ever read. */
export function readXml(content: Uint8Array, namespace: string): Element {
  let text = "";
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(content);
  } catch {
    refuse("Plik nie jest zapisany w UTF-8.", "The file is not in UTF-8.");
  }
  const parser = new SaxesParser({ xmlns: true });
  const top: Element = { name: "", children: [], text: "" };
  const path = [top];
  parser.on("xmldecl", ({ encoding }) => { if (encoding && !/^utf-?8$/i.test(encoding)) refuse("Plik nie jest zapisany w UTF-8.", "The file is not in UTF-8."); });
  parser.on("doctype", () => refuse("Plik ma deklarację DOCTYPE. Ze względów bezpieczeństwa takie pliki nie są czytane.", "The file has a DOCTYPE declaration. For safety such files are not read."));
  parser.on("error", () => refuse("Plik nie jest poprawnym dokumentem XML.", "The file is not a correct XML document."));
  parser.on("opentag", ({ uri, local }) => {
    if (path.length > MAX_DEPTH) refuse("Plik ma zbyt wiele poziomów zagnieżdżenia.", "The file has too many nested levels.");
    const element = { name: uri === namespace ? local : `{${uri}}${local}`, children: [], text: "" };
    path.at(-1)!.children.push(element);
    path.push(element);
  });
  parser.on("closetag", () => { path.pop(); });
  const add = (part: string) => { path.at(-1)!.text += part; };
  parser.on("text", add);
  parser.on("cdata", add);
  parser.write(text).close();
  return top;
}
