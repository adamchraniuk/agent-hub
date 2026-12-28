<script setup lang="ts">
import { computed, ref } from "vue";
import type { FlowEdge, FlowGraph, FlowHop, FlowNode } from "../../../../shared/types.ts";
import { edgeKey, linkGeometry, NODE_HEIGHT, NODE_WIDTH, sidePorts } from "../../flow.ts";

const props = defineProps<{
  graph: FlowGraph;
  selected?: string;
  /** Hops of the current step already walked, the active one last. */
  walked: FlowHop[];
  /** Restarts the moving packet when the same hop is walked twice in a row. */
  hopKey: number;
}>();
const emit = defineEmits<{ select: [id: string | undefined] }>();

const hovered = ref<string>();

const nodeById = computed(() => new Map(props.graph.nodes.map((node) => [node.id, node])));

const ports = computed(() => sidePorts(props.graph.nodes, props.graph.edges));

function geometry(edge: FlowEdge, fromId: string, toId: string) {
  const from = nodeById.value.get(fromId);
  const to = nodeById.value.get(toId);
  if (!from || !to) return undefined;
  const port = (id: string) => ports.value.get(`${edge.id}@${id}`) ?? 0;
  return linkGeometry(from, to, props.graph.nodes, port(fromId), port(toId));
}

const edges = computed(() =>
  props.graph.edges.flatMap((edge) => {
    const shape = geometry(edge, edge.from, edge.to);
    return shape ? [{ ...edge, key: edgeKey(edge.from, edge.to), ...shape }] : [];
  }),
);

const focus = computed(() => hovered.value ?? props.selected);

const neighbours = computed(() => {
  const id = focus.value;
  if (!id) return undefined;
  const near = new Set([id]);
  for (const edge of props.graph.edges) {
    if (edge.from === id) near.add(edge.to);
    if (edge.to === id) near.add(edge.from);
  }
  return near;
});

const walkedEdges = computed(() => new Set(props.walked.map((hop) => edgeKey(hop.from, hop.to))));
const walkedNodes = computed(() => new Set(props.walked.flatMap((hop) => [hop.from, hop.to])));

const active = computed(() => {
  const hop = props.walked.at(-1);
  if (!hop) return undefined;
  const edge = props.graph.edges.find((candidate) => edgeKey(candidate.from, candidate.to) === edgeKey(hop.from, hop.to));
  const shape = edge && geometry(edge, hop.from, hop.to);
  return shape ? { hop, edge, label: edge.from === hop.from ? edge.label : "returns", ...shape } : undefined;
});

const replaying = computed(() => props.walked.length > 0);

function edgeClass(edge: FlowEdge & { key: string }) {
  const touchesFocus = focus.value !== undefined && (edge.from === focus.value || edge.to === focus.value);
  return {
    secondary: edge.secondary,
    focus: touchesFocus,
    walked: walkedEdges.value.has(edge.key),
    dim: (neighbours.value !== undefined && !touchesFocus) || (replaying.value && !walkedEdges.value.has(edge.key) && !touchesFocus),
  };
}

function nodeClass(node: FlowNode) {
  return [
    `kind-${node.kind}`,
    {
      selected: node.id === props.selected,
      walked: walkedNodes.value.has(node.id),
      active: active.value?.hop.to === node.id,
      dim:
        (neighbours.value !== undefined && !neighbours.value.has(node.id)) ||
        (neighbours.value === undefined && replaying.value && !walkedNodes.value.has(node.id)),
    },
  ];
}

function toggle(id: string) {
  emit("select", props.selected === id ? undefined : id);
}

const vBegin = { mounted: (element: SVGAnimationElement) => element.beginElement() };
</script>

<template>
  <svg
    class="flow-graph"
    :viewBox="`0 0 ${graph.width} ${graph.height}`"
    role="group"
    aria-label="How the app is connected"
    @click.self="emit('select', undefined)"
  >
    <defs>
      <marker id="flow-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
        <path d="M 0 0 L 10 5 L 0 10 z" class="arrow-head" />
      </marker>
    </defs>

    <g class="groups">
      <g v-for="group in graph.groups" :key="group.id">
        <rect :x="group.x" :y="group.y" :width="group.width" :height="group.height" rx="14" class="group" />
        <text :x="group.x + 12" :y="group.y + 18" class="group-label">{{ group.label }}</text>
      </g>
    </g>

    <g class="edges">
      <path v-for="edge in edges" :key="edge.id" :d="edge.d" class="edge" :class="edgeClass(edge)">
        <title>{{ edge.from }} → {{ edge.to }}: {{ edge.label }}</title>
      </path>
    </g>

    <g v-if="active" class="active-hop">
      <path :d="active.d" class="hop-line" marker-end="url(#flow-arrow)" />
      <circle :key="hopKey" r="6" class="packet">
        <animateMotion v-begin :path="active.d" dur="0.55s" begin="indefinite" fill="freeze" />
      </circle>
    </g>

    <g class="nodes">
      <g
        v-for="node in graph.nodes"
        :key="node.id"
        class="node"
        :class="nodeClass(node)"
        :transform="`translate(${node.x - NODE_WIDTH / 2}, ${node.y - NODE_HEIGHT / 2})`"
        tabindex="0"
        role="button"
        :aria-pressed="node.id === selected"
        :aria-label="`${node.label}${node.sublabel ? `, ${node.sublabel}` : ''}`"
        @click="toggle(node.id)"
        @keydown.enter.prevent="toggle(node.id)"
        @keydown.space.prevent="toggle(node.id)"
        @mouseenter="hovered = node.id"
        @mouseleave="hovered = undefined"
        @focus="hovered = node.id"
        @blur="hovered = undefined"
      >
        <rect :width="NODE_WIDTH" :height="NODE_HEIGHT" :rx="node.kind === 'actor' ? NODE_HEIGHT / 2 : 9" class="body" />
        <line v-if="node.kind === 'storage'" x1="0" :x2="NODE_WIDTH" y1="9" y2="9" class="storage-lid" />
        <text :x="NODE_WIDTH / 2" :y="node.sublabel ? 21 : 29" text-anchor="middle" class="label">{{ node.label }}</text>
        <text v-if="node.sublabel" :x="NODE_WIDTH / 2" y="37" text-anchor="middle" class="sublabel">{{ node.sublabel }}</text>
        <g v-if="node.needsApproval" class="approval-mark" :transform="`translate(${NODE_WIDTH - 10}, 0)`">
          <circle r="8" />
          <path d="M -3.5 0 L -1 2.5 L 3.5 -2.5" />
        </g>
      </g>
    </g>

    <g v-if="active" class="hop-label" :transform="`translate(${active.mid.x}, ${active.mid.y - 10})`">
      <text text-anchor="middle">{{ active.label }}</text>
    </g>
  </svg>
</template>

<style scoped>
.flow-graph {
  display: block;
  width: 100%;
  min-width: 820px;
  height: auto;
  font-family: inherit;
  user-select: none;
}

.group {
  fill: color-mix(in srgb, var(--surface) 55%, transparent);
  stroke: var(--line);
  stroke-dasharray: 4 4;
}

.group-label {
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  fill: var(--muted);
}

.edge {
  fill: none;
  stroke: color-mix(in srgb, var(--muted) 55%, transparent);
  stroke-width: 1.4;
  transition: opacity 0.2s, stroke 0.2s;
}

.edge.secondary {
  stroke-dasharray: 5 5;
}

.edge.focus {
  stroke: var(--accent);
  stroke-width: 2.2;
}

.edge.walked {
  stroke: var(--accent);
  stroke-width: 2.6;
}

.edge.dim {
  opacity: 0.18;
}

.arrow-head {
  fill: var(--accent);
}

.hop-line {
  fill: none;
  stroke: var(--accent);
  stroke-width: 3.4;
  stroke-dasharray: 9 7;
  animation: flow-dash 0.7s linear infinite;
}

@keyframes flow-dash {
  to {
    stroke-dashoffset: -16;
  }
}

.packet {
  fill: var(--accent);
  stroke: var(--surface);
  stroke-width: 2;
}

.hop-label {
  pointer-events: none;
}

.hop-label text {
  font-size: 12px;
  font-weight: 600;
  fill: var(--ink);
  paint-order: stroke;
  stroke: var(--bg);
  stroke-width: 5px;
  stroke-linejoin: round;
}

.node {
  cursor: pointer;
  transition: opacity 0.2s;
}

.node:focus {
  outline: none;
}

.node:focus-visible .body {
  stroke: var(--accent);
  stroke-width: 2.5;
}

.node .body {
  fill: var(--surface);
  stroke: var(--line);
  stroke-width: 1.3;
  transition: stroke 0.2s, fill 0.2s;
}

.node .label {
  font-size: 13px;
  font-weight: 600;
  fill: var(--ink);
}

.node .sublabel {
  font-size: 10.5px;
  fill: var(--muted);
}

.kind-actor .body {
  fill: var(--ink);
  stroke: var(--ink);
}

.kind-actor .label {
  fill: var(--bg);
}

.kind-actor .sublabel {
  fill: color-mix(in srgb, var(--bg) 75%, transparent);
}

.kind-ui .body {
  fill: var(--card);
}

.kind-agent .body {
  fill: color-mix(in srgb, var(--accent) 16%, var(--surface));
  stroke: color-mix(in srgb, var(--accent) 55%, var(--line));
}

.kind-model .body {
  fill: var(--gap);
  stroke: var(--gap-ink);
  stroke-dasharray: 5 3;
}

.kind-tool .label {
  font-family: ui-monospace, "SF Mono", Menlo, monospace;
  font-size: 12.5px;
}

.kind-tool .body {
  stroke: color-mix(in srgb, var(--accent) 40%, var(--line));
}

.kind-storage .body,
.kind-state .body {
  fill: color-mix(in srgb, var(--muted) 10%, var(--surface));
}

.storage-lid {
  stroke: var(--line);
}

.approval-mark circle {
  fill: var(--gap-ink);
}

.approval-mark path {
  fill: none;
  stroke: var(--gap);
  stroke-width: 1.8;
  stroke-linecap: round;
}

.node.walked .body {
  stroke: var(--accent);
  stroke-width: 2;
}

.node.active .body {
  stroke: var(--accent);
  stroke-width: 3;
  animation: flow-pulse 0.9s ease-in-out infinite alternate;
}

@keyframes flow-pulse {
  from {
    stroke-opacity: 1;
  }
  to {
    stroke-opacity: 0.35;
  }
}

.node.selected .body {
  stroke: var(--accent);
  stroke-width: 3;
}

.node.dim {
  opacity: 0.32;
}

@media (prefers-reduced-motion: reduce) {
  .hop-line,
  .node.active .body {
    animation: none;
  }
}
</style>
