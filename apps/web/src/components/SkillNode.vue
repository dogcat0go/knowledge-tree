<script setup lang="ts">
import { Handle, Position } from "@vue-flow/core";
import type { TreeNode } from "../types";

defineProps<{
  node: TreeNode;
  active: boolean;
  collapsible?: boolean;
  collapsed?: boolean;
  childCount?: number;
}>();
const emit = defineEmits<{ toggle: [] }>();

const LEVEL_NAMES = ["项目", "1 阶", "2 阶", "3 阶"];
</script>

<template>
  <div
    class="skill-node"
    :class="[`lv-${Math.min(node.level, 3)}`, { active, collapsible }]"
    role="button"
    :aria-label="node.title"
  >
    <Handle type="target" :position="Position.Left" />
    <button
      v-if="collapsible"
      type="button"
      class="skill-fold"
      :aria-expanded="!collapsed"
      :aria-label="collapsed ? '展开子节点' : '折叠子节点'"
      @click.stop="emit('toggle')"
    >
      <span class="skill-fold-chevron" :class="{ folded: collapsed }">▾</span>
      <span v-if="collapsed && childCount" class="skill-fold-count">{{ childCount }}</span>
    </button>
    <span class="skill-badge">{{ LEVEL_NAMES[Math.min(node.level, 3)] }}</span>
    <span class="skill-title">{{ node.title }}</span>
    <Handle type="source" :position="Position.Right" />
  </div>
</template>
