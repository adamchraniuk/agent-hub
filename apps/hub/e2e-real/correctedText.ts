import { withFixes } from "../../writing-assistant/server/src/harness/fixes";
import { store } from "../src/lib/store/db";

/** Saves a corrected text of a person, as the agent makes it after an answer of its model. The tests have no model. */
const text = "Spotkanie odbendzie się w piątek o 10:00 a ilość miejsc jest ograniczona.";
const changes = [{ before: "odbendzie", after: "odbędzie", reason: "ortografia" }, { before: "", after: ",", reason: "przecinek przed „a”" }, { before: "ilość", after: "liczba", reason: "miejsca da się policzyć" }].map((change) => ({ ...change, blocked: "" }));
const at = [text.indexOf("odbendzie"), text.indexOf(" a ilość"), text.indexOf("ilość")];
const content = { title: "Poprawiony tekst", notes: "", warnings: [], ...withFixes(text, at, changes) };
const { id } = await store().artifacts.save({ owner: process.argv[2]!, agentId: "writing", kind: "text", key: "real-text", name: "Poprawiony tekst: Spotkanie", content });
console.log(id);
process.exit(0);
