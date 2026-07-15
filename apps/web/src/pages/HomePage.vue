<script setup lang="ts">
import { ref } from "vue";
import { loadProjects } from "../composables/useTree";
import type { Project } from "../types";

const projects = ref<Project[]>([]);
loadProjects().then((ps) => (projects.value = ps));

function countNodes(p: Project): number {
  const walk = (n: Project["tree"]): number =>
    1 + n.children.reduce((s, c) => s + walk(c), 0);
  return walk(p.tree);
}
</script>

<template>
  <div class="home">
    <h1 class="home-title">选择一棵知识树，开始点亮技能</h1>
    <div class="project-grid">
      <RouterLink
        v-for="p in projects"
        :key="p.id"
        :to="`/tree/${p.id}`"
        class="project-card"
      >
        <h2>{{ p.name }}</h2>
        <p>{{ p.description }}</p>
        <span class="project-meta">{{ countNodes(p) }} 个知识节点</span>
      </RouterLink>
    </div>
  </div>
</template>
