<script setup lang="ts">
import { computed, ref } from "vue";
import { NODE } from "./geometry";
import type { AgentGraph, GraphHop } from "./types";
import { draw, highlight, linkName, nodeName } from "./view";

const props = defineProps<{
  graph: AgentGraph;
  selected?: string;
  /** Hops of the current step already walked, the active one last. */
  walked: GraphHop[];
  /** Restarts the moving dot when the same link is walked twice in a row. */
  hopKey: string | number;
}>();
const emit = defineEmits<{ select: [id: string | undefined] }>();

const hovered = ref<string>();
const drawing = computed(() => draw(props.graph));
const look = computed(() => highlight(drawing.value, { focus: hovered.value ?? props.selected, selected: props.selected, walked: props.walked }));

const toggle = (id: string) => emit("select", props.selected === id ? undefined : id);
const onFocus = (event: FocusEvent, id: string) => {
  if ((event.currentTarget as Element).matches(":focus-visible")) hovered.value = id;
};
const vBegin = { mounted: (element: SVGAnimationElement) => element.beginElement(), getSSRProps: () => ({}) };
</script>

<template>
  <svg class="agent-graph" :viewBox="`0 0 ${graph.width} ${graph.height}`" role="group" aria-label="How the agent works" @click.self="emit('select', undefined)">
    <defs>
      <marker id="agent-graph-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
        <path d="M 0 0 L 10 5 L 0 10 z" class="arrow-head" />
      </marker>
    </defs>
    <g v-for="group in graph.groups" :key="group.id">
      <rect :x="group.x" :y="group.y" :width="group.width" :height="group.height" rx="14" class="group" />
      <text :x="group.x + 12" :y="group.y + 18" class="group-label">{{ group.label }}</text>
    </g>
    <path v-for="link in drawing.links" :key="link.key" :d="link.d" :class="look.linkClass(link)"><title>{{ linkName(link) }}</title></path>
    <g v-if="look.active">
      <path :d="look.active.d" class="hop-line" marker-end="url(#agent-graph-arrow)" />
      <circle :key="hopKey" r="6" class="packet"><animateMotion v-begin :path="look.active.d" dur="0.55s" begin="indefinite" fill="freeze" /></circle>
    </g>
    <g
      v-for="node in graph.nodes"
      :key="node.id"
      :transform="`translate(${node.x - NODE.width / 2}, ${node.y - NODE.height / 2})`"
      tabindex="0"
      role="button"
      :aria-pressed="node.id === selected"
      :aria-label="nodeName(node)"
      :class="look.nodeClass(node)"
      @click="toggle(node.id)"
      @keydown.enter.prevent="toggle(node.id)"
      @keydown.space.prevent="toggle(node.id)"
      @mouseenter="hovered = node.id"
      @mouseleave="hovered = undefined"
      @focus="onFocus($event, node.id)"
      @blur="hovered = undefined"
    >
      <rect :width="NODE.width" :height="NODE.height" :rx="node.kind === 'actor' ? NODE.height / 2 : 9" class="body" />
      <line v-if="node.kind === 'storage'" x1="0" :x2="NODE.width" y1="9" y2="9" class="storage-lid" />
      <text :x="NODE.width / 2" :y="node.sub ? 21 : 29" class="label">{{ node.label }}</text>
      <text v-if="node.sub" :x="NODE.width / 2" y="37" class="sublabel">{{ node.sub }}</text>
      <g v-if="node.needsApproval" class="approval-mark" :transform="`translate(${NODE.width - 10}, 0)`">
        <circle r="8" />
        <path d="M -3.5 0 L -1 2.5 L 3.5 -2.5" />
      </g>
    </g>
    <text v-if="look.active?.label" class="hop-label" :x="look.active.mid.x" :y="look.active.mid.y - 10">{{ look.active.label }}</text>
  </svg>
</template>
