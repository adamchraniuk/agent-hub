import { afterAll, expect, test } from "bun:test";
import { rmSync } from "node:fs";
import { join } from "node:path";
import { compileScript, parse } from "@vue/compiler-sfc";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { type Component, createSSRApp } from "vue";
import { renderToString } from "@vue/server-renderer";
import { GraphCanvas } from "./GraphCanvas";
import { type AgentGraph, define, draw, highlight, hops, linked, problems } from "./index";

const graph: AgentGraph = define({
  width: 860, height: 260,
  groups: [{ id: "g", label: "Server", x: 230, y: 10, width: 620, height: 240 }],
  nodes: [
    { id: "you", label: "You", kind: "actor", x: 108, y: 60 },
    { id: "api", label: "/api", sub: "chat", kind: "route", x: 324, y: 60 },
    { id: "tool", label: "order", kind: "tool", x: 544, y: 60, needsApproval: true },
    { id: "db", label: "db", sub: "Postgres", kind: "storage", x: 760, y: 60 },
    { id: "log", label: "log", kind: "state", x: 760, y: 180 },
  ],
  edges: [["you", "api", "message"], ["api", "tool", "call"], ["api", "db", "read", "rare", 200], ["db", "log"]],
});

const compiled = join(import.meta.dir, `.vue-${process.pid}.ts`);
afterAll(() => rmSync(compiled, { force: true }));

/** The tags with their attributes in one order, without what only one of the two libraries writes. */
const plain = (html: string) =>
  html.replace(/<!--.*?-->/g, "").replace(/>\s+</g, "><").replace(/<(\w+)([^>]*?)\/?>/g, (_, tag: string, attributes: string) => {
    const all = [...attributes.matchAll(/([\w:-]+)="([^"]*)"/g)].map(([, name, value]) => `${name}=${name === "class" ? value!.trim() : value}`);
    return `<${tag} ${all.toSorted().join(" ")}>`;
  });

test("React and Vue draw the same graph", async () => {
  const { descriptor } = parse(await Bun.file(join(import.meta.dir, "GraphCanvas.vue")).text());
  await Bun.write(compiled, compileScript(descriptor, { id: "test", inlineTemplate: true, templateOptions: { ssr: true, ssrCssVars: [] } }).content);
  const Vue = ((await import(compiled)) as { default: Component }).default;
  for (const [selected, path] of [[undefined, []], ["api", []], [undefined, ["you", "api", "db"]], ["db", ["api", "you"]]] as const) {
    const props = { graph, walked: hops([...path]), hopKey: "0" };
    const react = renderToStaticMarkup(createElement(GraphCanvas, { ...props, selected: selected ?? null, onSelect: () => {} }));
    expect(plain(await renderToString(createSSRApp(Vue, { ...props, selected })))).toBe(plain(react));
  }
});

test("a replay marks the way, and names it backwards as a return", () => {
  const drawing = draw(graph);
  const there = highlight(drawing, { walked: hops(["you", "api", "tool"]) });
  expect(there.active?.label).toBe("call");
  expect(highlight(drawing, { walked: hops(["tool", "api"]) }).active?.label).toBe("returns");
  expect(graph.nodes.map((n) => there.nodeClass(n))).toEqual(["node kind-actor walked", "node kind-route walked", "node kind-tool walked active", "node kind-storage dim", "node kind-state dim"]);
  expect(highlight(drawing, { focus: "log", walked: [] }).nodeClass(graph.nodes[0]!)).toContain("dim");
});

test("a path becomes hops, and only links of the graph count", () => {
  expect(hops(["a", "a", "b"])).toEqual([{ from: "a", to: "b" }]);
  expect([linked(graph, { from: "api", to: "you" }), linked(graph, { from: "you", to: "db" })]).toEqual([true, false]);
});

test("faults of a graph are found", () => {
  expect(problems(graph)).toEqual([]);
  const bad = define({ width: 300, height: 100, groups: [], nodes: [{ id: "a", label: "a", kind: "ui", x: 100, y: 50 }, { id: "b", label: "b", kind: "ui", x: 150, y: 50 }, { id: "b", label: "b", kind: "ui", x: 400, y: 50 }], edges: [["a", "b"], ["b", "a"], ["a", "c"]] });
  expect(problems(bad)).toEqual(["b is there twice", "b is off the canvas", "a overlaps b", "a - c joins a box that does not exist", "a - b is linked twice"]);
});

test("links there and back are two links", () => {
  const both = define({ ...graph, edges: [["you", "api", "message"], ["api", "you", "answer"]] });
  expect(new Set(draw(both).links.map((l) => l.key)).size).toBe(2);
});
