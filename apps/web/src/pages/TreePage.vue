<script setup lang="ts">
import { computed, ref } from "vue";
import { useRoute, useRouter } from "vue-router";
import SkillTree from "../components/SkillTree.vue";
import NodeDrawer from "../components/NodeDrawer.vue";
import { loadProjects } from "../composables/useTree";
import type { Project, TreeNode } from "../types";

const route = useRoute();
const router = useRouter();
const project = ref<Project | null>(null);
const isDev = import.meta.env.DEV;

loadProjects().then((ps) => {
  project.value = ps.find((p) => p.id === route.params.project) ?? null;
});

const nodeMap = computed(() => {
  const m = new Map<string, TreeNode>();
  const walk = (n: TreeNode) => {
    m.set(n.id, n);
    n.children.forEach(walk);
  };
  if (project.value) walk(project.value.tree);
  return m;
});

const selected = computed(
  () => nodeMap.value.get(String(route.query.node ?? "")) ?? null,
);

function select(id: string) {
  router.replace({ query: { node: id } });
}
function close() {
  router.replace({ query: {} });
}
</script>

<template>
  <div class="tree-page">
    <SkillTree
      v-if="project"
      :root="project.tree"
      :selected-id="selected?.id ?? null"
      @select="select"
    />
    <p v-else class="tree-loading">加载中…</p>
    <RouterLink
      v-if="project && isDev"
      :to="`/admin/${project.id}`"
      class="admin-link"
    >
      管理模式
    </RouterLink>
    <NodeDrawer :node="selected" @close="close" />
  </div>
</template>
