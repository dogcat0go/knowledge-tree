<script setup lang="ts">
import { Handle, Position } from "@vue-flow/core";
import type { TreeNode } from "../types";

defineProps<{ node: TreeNode; active: boolean }>();

const LEVEL_NAMES = ["项目", "1 阶", "2 阶", "3 阶"];
</script>

<template>
  <div
    class="skill-node"
    :class="[`lv-${Math.min(node.level, 3)}`, { active }]"
    role="button"
    :aria-label="node.title"
  >
    <Handle type="target" :position="Position.Left" />
    <span class="skill-badge">{{ LEVEL_NAMES[Math.min(node.level, 3)] }}</span>
    <span class="skill-title">{{ node.title }}</span>
    <Handle type="source" :position="Position.Right" />
  </div>
</template>
