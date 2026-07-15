<script setup lang="ts">
import { computed, onMounted, onUnmounted } from "vue";
import { renderMarkdown } from "../markdown";
import type { TreeNode } from "../types";

const props = defineProps<{ node: TreeNode | null }>();
const emit = defineEmits<{ close: [] }>();

const html = computed(() =>
  props.node
    ? renderMarkdown(props.node.content || "该节点暂无内容。", props.node.dir)
    : "",
);

function onKey(e: KeyboardEvent) {
  if (e.key === "Escape") emit("close");
}
onMounted(() => window.addEventListener("keydown", onKey));
onUnmounted(() => window.removeEventListener("keydown", onKey));
</script>

<template>
  <Transition name="drawer">
    <div v-if="node" class="drawer-mask" @click.self="emit('close')">
      <section class="drawer-panel">
        <header class="drawer-header">
          <span class="skill-badge" :class="`lv-${Math.min(node.level, 3)}`">
            {{ node.level === 0 ? "项目" : `${node.level} 阶` }}
          </span>
          <h1>{{ node.title }}</h1>
          <button class="drawer-close" @click="emit('close')">✕</button>
        </header>
        <article class="md-body" v-html="html" />
      </section>
    </div>
  </Transition>
</template>
