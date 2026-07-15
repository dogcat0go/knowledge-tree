<script setup lang="ts">
import { computed } from "vue";
import { VueFlow } from "@vue-flow/core";
import type { Edge, Node, NodeMouseEvent } from "@vue-flow/core";
import { Background } from "@vue-flow/background";
import { Controls } from "@vue-flow/controls";
import SkillNode from "./SkillNode.vue";
import type { TreeNode } from "../types";

const props = defineProps<{ root: TreeNode; selectedId: string | null }>();
const emit = defineEmits<{ select: [id: string] }>();

const COL_W = 320;
const ROW_H = 110;

const graph = computed(() => {
  const nodes: Node[] = [];
  const edges: Edge[] = [];
  const all = new Map<string, TreeNode>();
  let row = 0;

  // 横向分层布局：深度决定列，叶子按行排，分支节点垂直居中于其子树
  const place = (n: TreeNode, depth: number): number => {
    all.set(n.id, n);
    let y: number;
    if (n.children.length === 0) {
      y = row++ * ROW_H;
    } else {
      const ys = n.children.map((c) => place(c, depth + 1));
      y = (ys[0] + ys[ys.length - 1]) / 2;
    }
    nodes.push({
      id: n.id,
      type: "skill",
      position: { x: depth * COL_W, y },
      data: n,
    });
    for (const c of n.children) {
      edges.push({
        id: `t:${n.id}->${c.id}`,
        source: n.id,
        target: c.id,
        type: "smoothstep",
        class: "edge-tree",
      });
    }
    return y;
  };
  place(props.root, 0);

  // requires 前置依赖连线（虚线高亮）
  for (const n of all.values()) {
    for (const r of n.requires) {
      if (all.has(r)) {
        edges.push({
          id: `r:${r}->${n.id}`,
          source: r,
          target: n.id,
          animated: true,
          class: "edge-requires",
        });
      }
    }
  }
  return { nodes, edges };
});

function onNodeClick(e: NodeMouseEvent) {
  emit("select", e.node.id);
}
</script>

<template>
  <VueFlow
    class="skill-tree"
    :nodes="graph.nodes"
    :edges="graph.edges"
    :min-zoom="0.2"
    :max-zoom="2"
    :nodes-draggable="false"
    :nodes-connectable="false"
    :edges-updatable="false"
    fit-view-on-init
    @node-click="onNodeClick"
  >
    <Background :gap="26" pattern-color="#2c3444" />
    <Controls :show-interactive="false" position="bottom-right" />
    <template #node-skill="nodeProps">
      <SkillNode :node="nodeProps.data" :active="nodeProps.id === selectedId" />
    </template>
  </VueFlow>
</template>
