<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { VueFlow, useVueFlow } from "@vue-flow/core";
import type { Edge, Node, NodeDragEvent, NodeMouseEvent } from "@vue-flow/core";
import { Background } from "@vue-flow/background";
import { Controls } from "@vue-flow/controls";
import SkillNode from "./SkillNode.vue";
import type { TreeNode } from "../types";

const props = defineProps<{
  root: TreeNode;
  selectedId: string | null;
  editable?: boolean;
}>();
const emit = defineEmits<{
  select: [id: string];
  drop: [payload: { source: TreeNode; target: TreeNode | null; alt: boolean }];
}>();

const { getIntersectingNodes, fitView } = useVueFlow();

const COL_W = 320;
const ROW_H = 110;

/** 折叠的节点 id；默认折叠所有有子节点的非根节点，避免大树一次铺开 */
const collapsed = ref(new Set<string>());

function collectCollapsible(n: TreeNode, skipRoot: boolean, into: Set<string>) {
  if (n.children.length > 0) {
    if (!skipRoot) into.add(n.id);
    for (const c of n.children) collectCollapsible(c, false, into);
  }
}

watch(
  () => props.root.id,
  () => {
    const next = new Set<string>();
    collectCollapsible(props.root, true, next);
    collapsed.value = next;
  },
  { immediate: true },
);

function toggle(id: string) {
  const next = new Set(collapsed.value);
  if (next.has(id)) next.delete(id);
  else next.add(id);
  collapsed.value = next;
  requestAnimationFrame(() => fitView({ padding: 0.15, duration: 200 }));
}

function expandAll() {
  collapsed.value = new Set();
  requestAnimationFrame(() => fitView({ padding: 0.15, duration: 200 }));
}

function collapseBranches() {
  const next = new Set<string>();
  collectCollapsible(props.root, true, next);
  collapsed.value = next;
  requestAnimationFrame(() => fitView({ padding: 0.15, duration: 200 }));
}

const graph = computed(() => {
  const nodes: Node[] = [];
  const edges: Edge[] = [];
  const folded = collapsed.value;
  let row = 0;

  const place = (n: TreeNode, depth: number): number => {
    let y: number;
    const kids = n.children;
    const isFolded = kids.length > 0 && folded.has(n.id);
    if (kids.length === 0 || isFolded) {
      y = row++ * ROW_H;
    } else {
      const ys = kids.map((c) => place(c, depth + 1));
      y = (ys[0] + ys[ys.length - 1]) / 2;
    }
    nodes.push({
      id: n.id,
      type: "skill",
      position: { x: depth * COL_W, y },
      data: {
        ...n,
        _collapsible: kids.length > 0,
        _collapsed: isFolded,
        _childCount: kids.length,
      },
    });
    if (!isFolded) {
      for (const c of kids) {
        edges.push({
          id: `t:${n.id}->${c.id}`,
          source: n.id,
          target: c.id,
          type: "smoothstep",
          class: "edge-tree",
        });
      }
    }
    return y;
  };
  place(props.root, 0);
  return { nodes, edges };
});

function onNodeClick(e: NodeMouseEvent) {
  emit("select", e.node.id);
}

function onNodeDragStop(e: NodeDragEvent) {
  if (!props.editable) return;
  const hit = (e.intersections ?? getIntersectingNodes(e.node))[0];
  emit("drop", {
    source: e.node.data as TreeNode,
    target: hit ? (hit.data as TreeNode) : null,
    alt: (e.event as MouseEvent).altKey ?? false,
  });
}
</script>

<template>
  <div class="skill-tree-wrap">
    <div class="tree-fold-bar">
      <button type="button" class="tree-fold-btn" @click="expandAll">全部展开</button>
      <button type="button" class="tree-fold-btn" @click="collapseBranches">折叠分支</button>
    </div>
    <VueFlow
      class="skill-tree"
      :nodes="graph.nodes"
      :edges="graph.edges"
      :min-zoom="0.2"
      :max-zoom="2"
      :nodes-draggable="editable === true"
      :nodes-connectable="false"
      :edges-updatable="false"
      fit-view-on-init
      @node-click="onNodeClick"
      @node-drag-stop="onNodeDragStop"
    >
      <Background :gap="26" pattern-color="#2c3444" />
      <Controls :show-interactive="false" position="bottom-right" />
      <template #node-skill="nodeProps">
        <SkillNode
          :node="nodeProps.data"
          :active="nodeProps.id === selectedId"
          :collapsible="nodeProps.data._collapsible"
          :collapsed="nodeProps.data._collapsed"
          :child-count="nodeProps.data._childCount"
          @toggle="toggle(nodeProps.id)"
        />
      </template>
    </VueFlow>
  </div>
</template>
